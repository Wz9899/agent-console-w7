import json
import os
import sys
import time
from datetime import datetime
from pathlib import Path

import requests

from tools import AGENT_TOOLS, execute_tool
from validators import (validate_user_input, validate_llm_response,
                        validate_tool_args, validate_tool_result)

ROOT = Path(__file__).resolve().parent
BASE_URL = "https://api.deepseek.com"
DEFAULT_MODEL = "deepseek-chat"
MAX_RETRIES = 3                 # API 网络错误最大重试次数
RETRY_BASE_DELAY = 1.0          # 指数退避基础延迟（秒）
KEEP_RECENT_TOOL_MSGS = 8       # 上下文裁剪：保留最近 N 条工具消息，更早的摘要化

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SYSTEM_PROMPT = (
    "你是 MCU 手表开发智能助手。工作纪律：\n"
    "1. 任何数值计算与单位换算必须调用工具完成，严禁心算；\n"
    "2. 工具返回结果是唯一可信数值来源，回答中的数值必须与工具结果一致；\n"
    "3. 回答最后单独一行以 'Answer: <结论>' 收尾。"
)


def load_api_key() -> str:
    """Key 加载顺序：环境变量 → 本目录 .env → W1 工程目录 .env（三周共用）。"""
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if key:
        return key
    for path in (ROOT / ".env", ROOT.parent / "mcu-code-agent" / ".env"):
        if path.exists():
            for raw in path.read_text(encoding="utf-8-sig").splitlines():
                line = raw.strip()
                if line.startswith("DEEPSEEK_API_KEY="):
                    value = line.split("=", 1)[1].strip().strip("'\"")
                    if value:
                        return value
    return ""


class LoopLimitReached(Exception):
    """达到最大轮数时抛出，由 run() 捕获后优雅终止。"""


class AgentLoop:
    """生产级 Agent 执行循环。

    config 可调参数：
        max_turns     最大执行轮数（一轮 = 一次 LLM 调用及其后续工具执行），默认 8
        temperature   采样温度，默认 0（可复现）
        trim_context  是否启用上下文裁剪（拓展实践），默认 True
        verbose       是否打印过程日志
    """

    def __init__(self, api_key: str, model: str = DEFAULT_MODEL,
                 max_turns: int = 8, temperature: float = 0.0,
                 trim_context: bool = True, verbose: bool = True,
                 tools: list | None = None, system_prompt: str | None = None,
                 tool_executor=None):
        self.api_key = api_key
        self.model = model
        self.max_turns = max_turns
        self.temperature = temperature
        self.trim_context = trim_context
        self.verbose = verbose
        self.events = []            # 可观测事件流（落盘用）
        # 兼容层：week5/week6 的 RAGAgent / TracedAgentLoop 会传这三样进来，
        # 推上去的 week4 agent_loop 还是旧签名，所以在这里补上。
        self.tools = tools if tools is not None else AGENT_TOOLS
        self.system_prompt = system_prompt if system_prompt is not None else SYSTEM_PROMPT
        self.tool_executor = tool_executor if tool_executor is not None else execute_tool

    def _log(self, text: str):
        if self.verbose:
            print(f"  {text}")

    def _record(self, kind: str, **detail):
        self.events.append({"kind": kind, **detail})

    # ---------- 带指数退避的 LLM 调用（L2 结构校验内嵌） ----------

    def _chat_with_retry(self, messages: list) -> dict:
        headers = {"Authorization": f"Bearer {self.api_key}",
                   "Content-Type": "application/json"}
        payload = {"model": self.model, "messages": messages,
                   "temperature": self.temperature, "tools": self.tools}
        last_err = None
        for attempt in range(1, MAX_RETRIES + 1):
            try:
                resp = requests.post(f"{BASE_URL}/chat/completions", json=payload,
                                     headers=headers, timeout=120)
                if resp.status_code in (429, 500, 502, 503, 504):
                    raise RuntimeError(f"HTTP {resp.status_code}（可重试）")
                body = resp.json()
                ok, message, reason = validate_llm_response(body)      # L2 校验
                if not ok:
                    # 结构性失败不重试（重试同样请求大概率同错），直接终止
                    raise SystemExit(f"[错误] LLM 返回结构校验失败: {reason}")
                return message
            except (requests.RequestException, json.JSONDecodeError,
                    RuntimeError, KeyError) as exc:
                last_err = exc
                if attempt < MAX_RETRIES:
                    delay = RETRY_BASE_DELAY * (2 ** (attempt - 1))    # 1s → 2s → 4s
                    self._log(f"[重试] 第 {attempt} 次失败（{exc}），{delay:.0f}s 后重试")
                    self._record("api_retry", attempt=str(exc), delay_s=delay)
                    time.sleep(delay)
        raise SystemExit(f"[错误] API 连续 {MAX_RETRIES} 次失败: {last_err}")

    # ---------- 上下文裁剪（拓展实践） ----------

    def _trim(self, messages: list):
        """把保留窗口之外的旧工具消息替换为摘要占位，控制上下文膨胀。"""
        if not self.trim_context:
            return
        tool_indices = [i for i, m in enumerate(messages) if m.get("role") == "tool"]
        for idx in tool_indices[:-KEEP_RECENT_TOOL_MSGS]:
            if len(messages[idx]["content"]) > 40:      # 短结果不值得替换
                messages[idx]["content"] = "[已裁剪] 早期工具结果（详见 trace 落盘）"

    # ---------- 主循环 ----------

    def run(self, question: str) -> dict:
        """执行完整 Agent Loop，返回含答案/轨迹/统计的记录。"""
        # L1 用户输入校验
        ok, text_or_reason = validate_user_input(question)
        if not ok:
            return {"status": "rejected", "reason": text_or_reason,
                    "question": question, "turns": 0, "events": self.events}

        messages = [{"role": "system", "content": self.system_prompt},
                    {"role": "user", "content": text_or_reason}]
        tool_call_count = 0
        turn = 0
        stopped_by_limit = False
        message = {}                # max_turns=0 时循环体不执行，需预置默认值

        while True:
            if turn >= self.max_turns:
                stopped_by_limit = True
                self._log(f"[轮数上限] 已达 max_turns={self.max_turns}，优雅终止")
                self._record("limit_reached", turns=turn)
                break
            turn += 1
            self._log(f"[第 {turn}/{self.max_turns} 轮] 调用 LLM…")
            message = self._chat_with_retry(messages)

            # ---- 工具调用分支 ----
            if message.get("tool_calls"):
                messages.append({"role": "assistant", "content": message.get("content"),
                                 "tool_calls": message["tool_calls"]})
                for tc in message["tool_calls"]:
                    name = tc["function"]["name"]
                    # L3 参数校验
                    ok, args, reason = validate_tool_args(name, tc["function"]["arguments"],
                                                          self.tools)
                    if not ok:
                        result = f"[参数校验失败] {reason}"
                        self._log(f"  [工具拒绝] {name}: {reason}")
                        self._record("tool_args_invalid", name=name, reason=reason)
                    else:
                        # 执行 + L4 结果校验（异常也转成字符串回填，让 LLM 自纠）
                        try:
                            raw = self.tool_executor(name, args)
                        except Exception as exc:        # noqa: BLE001 统一回填
                            raw = exc
                        ok, result = validate_tool_result(raw)
                        if ok:
                            tool_call_count += 1
                            self._log(f"  [工具调用] {result}")
                            self._record("tool_ok", name=name, args=args, result=result)
                        else:
                            self._log(f"  [工具错误] {result}")
                            self._record("tool_error", name=name, args=args, error=result)
                    messages.append({"role": "tool", "tool_call_id": tc["id"],
                                     "content": result})
                self._trim(messages)
                continue

            # ---- 最终答案分支 ----
            self._record("final_answer", turns=turn)
            break

        answer = message.get("content") or "(达到轮数上限，模型未给出最终回答)"
        if stopped_by_limit:
            # 轮数耗尽时收集已获得的工具结果作为部分答案
            tool_facts = [m["content"] for m in messages if m.get("role") == "tool"]
            answer += ("\n\n[已获得的工具结果]\n" + "\n".join(tool_facts[-5:])
                       if tool_facts else "")
        return {"status": "limit_reached" if stopped_by_limit else "completed",
                "question": question, "answer": answer, "turns": turn,
                "tool_call_count": tool_call_count, "messages": messages,
                "events": self.events,
                "ts": datetime.now().isoformat(timespec="seconds")}


# ---------------- 离线自测（无 API） ----------------

def _self_test():
    from validators import MAX_INPUT_CHARS
    loop = AgentLoop("dummy-key", verbose=False)
    # L1 拒绝空输入
    rec = loop.run("   ")
    assert rec["status"] == "rejected" and rec["turns"] == 0
    # L1 拒绝超长输入
    rec = loop.run("x" * (MAX_INPUT_CHARS + 1))
    assert rec["status"] == "rejected" and "过长" in rec["reason"]
    # 轮数上限配置生效（不发请求即终止的边界：max_turns=0）
    loop0 = AgentLoop("dummy-key", max_turns=0, verbose=False)
    rec = loop0.run("计算 2 的 10 次方")
    assert rec["status"] == "limit_reached"
    # 上下文裁剪不触碰短消息
    msgs = [{"role": "tool", "tool_call_id": str(i), "content": "x" * 50} for i in range(12)]
    loop._trim(msgs)
    trimmed = sum(1 for m in msgs if "已裁剪" in m["content"])
    assert trimmed == 4, f"应裁剪 4 条（12-8），实际 {trimmed}"
    assert msgs[0]["content"].startswith("[已裁剪]") and "已裁剪" not in msgs[-1]["content"]
    # 裁剪开关关闭时不裁剪
    loop_nt = AgentLoop("dummy-key", trim_context=False, verbose=False)
    msgs2 = [{"role": "tool", "tool_call_id": str(i), "content": "x" * 50} for i in range(12)]
    loop_nt._trim(msgs2)
    assert all("已裁剪" not in m["content"] for m in msgs2)
    print("agent_loop 离线自测: 全部通过 (L1拒绝×2 / 轮数上限×1 / 上下文裁剪×2)")


if __name__ == "__main__":
    _self_test()
