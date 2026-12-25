"""智能体总台的作业智能体统一调用层。

    python hub.py <agent_id> "<question>"
    python hub.py --list

每个 agent_id 形如 huofei_w4 / wangzhuo_w6，对应一份学员作业。
适配器在工作目录里跑完，把 {answer, meta} 写进临时文件，本文件只负责计时与汇总。
"""
import json
import os
import subprocess
import sys
import tempfile
import time

HUB = os.path.dirname(os.path.abspath(__file__))
MANIFEST = os.path.join(HUB, "manifest.json")
PY = sys.executable


def load_manifest():
    with open(MANIFEST, encoding="utf-8") as f:
        return json.load(f)


def invoke(agent_id, question, timeout=240, memory=""):
    agents = load_manifest()["agents"]
    if agent_id not in agents:
        raise KeyError(f"未知 agent_id: {agent_id}，可用：{', '.join(agents)}")
    spec = agents[agent_id]
    if memory:
        # 记忆直接拼进问题文本：23 份作业的入口不用改
        question = "【历史记忆】\n" + memory.strip() + "\n\n【本次任务】\n" + question
    adapter = os.path.join(HUB, "adapters", spec["adapter"])
    fd, outfile = tempfile.mkstemp(suffix=".json")
    os.close(fd)
    started = time.time()
    try:
        proc = subprocess.run(
            [PY, adapter, spec["owner"], question, outfile],
            capture_output=True, timeout=timeout, text=True, encoding="utf-8",
        )
        elapsed_ms = int((time.time() - started) * 1000)
        if os.path.getsize(outfile) == 0:
            return {"agent": agent_id, "ok": False, "answer": "",
                    "error": (proc.stderr or proc.stdout or "")[-800:],
                    "elapsed_ms": elapsed_ms}
        with open(outfile, encoding="utf-8") as f:
            payload = json.load(f)
        return {"agent": agent_id, "ok": True, "answer": payload["answer"],
                "meta": payload.get("meta", {}), "elapsed_ms": elapsed_ms}
    except subprocess.TimeoutExpired:
        return {"agent": agent_id, "ok": False, "answer": "",
                "error": f"超时 {timeout}s", "elapsed_ms": timeout * 1000}
    finally:
        if os.path.exists(outfile):
            os.remove(outfile)


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "--list":
        for aid, spec in load_manifest()["agents"].items():
            print(f"{aid:<16} {spec['owner']} {spec['week']} {spec['name']}")
    else:
        result = invoke(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "",
                        memory=sys.argv[3] if len(sys.argv) > 3 else "")
        print(json.dumps(result, ensure_ascii=False, indent=2))
