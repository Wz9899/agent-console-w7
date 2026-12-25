"""W5 RAG 问答作业的统一适配器。
用法: python w5.py <owner_id> <question> <outfile>
"""
import contextlib
import io
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _common import REPOS, emit, install_xiewenhao_shim, load_env, run_cli  # noqa: E402

load_env()
owner, question, outfile = sys.argv[1], sys.argv[2], sys.argv[3]

def _homework(name, fallback):
    """优先用交接包里的 wangzhuo-homework/<name>，没有就退回本机绝对路径。"""
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    cand = os.path.join(root, "wangzhuo-homework", name)
    return cand if os.path.isdir(cand) else fallback

W5_ZHUO = _homework("w5", r"C:\Users\user\Desktop\AI\agent-lab\W5\RAG知识问答")


def wangzhuo():
    sys.path.insert(0, W5_ZHUO)
    os.chdir(W5_ZHUO)
    import rag_agent
    with contextlib.redirect_stdout(io.StringIO()):
        r = rag_agent.run_agent(question, verbose=True, trace=False)
    return r.get("answer", ""), {"ok": r.get("ok"), "stats": r.get("stats", {})}


def yuyongjie():
    root = os.path.join(REPOS, "xian-pioneers", "week-05", "yuyongjie", "LLM")
    sys.path.insert(0, os.path.join(root, "src"))
    os.chdir(root)
    import kb_index
    import llm
    import rag_ask
    index = kb_index.load_index()
    client = llm.from_env(os.path.join(root, ".env"))
    with contextlib.redirect_stdout(io.StringIO()):
        answer, sources, refused = rag_ask.ask(question, index, client)
    text = "（知识库无相关内容，拒答）" if refused else answer
    return text, {"refused": refused, "sources": sources}


def huofei():
    root = os.path.join(REPOS, "huofei", "w5_agentic_rag")
    sys.path.insert(0, root)
    os.chdir(root)
    import loop as loopmod
    import rag
    import tools
    from llm import RealLLM
    rag.get_index(reload=True)
    model = RealLLM(api_key=os.environ.get("LLM_API_KEY"),
                    base_url=os.environ.get("LLM_BASE_URL"),
                    model=os.environ.get("LLM_MODEL"))
    with contextlib.redirect_stdout(io.StringIO()):
        agent = loopmod.AgentLoop(model, loopmod.Budget(
            max_rounds=6, max_tool_calls=10, max_calls_per_turn=3, max_wall_seconds=120))
        res = agent.run(question)
    payload = tools.RUN_CTX.final or {}
    answer = payload.get("answer") or res.answer
    return answer, {"stop_reason": res.stop_reason, "rounds": res.rounds,
                    "abstain": bool(payload.get("abstain", False))}


def xiewenhao():
    root = os.path.join(REPOS, "xiewenhao", "week5-rag-agent")
    sys.path.insert(0, root)
    sys.path.append(os.path.join(REPOS, "xiewenhao", "week4-agent-loop"))
    os.chdir(root)
    install_xiewenhao_shim()
    import importlib.util
    spec = importlib.util.spec_from_file_location("xwh_w5_main", os.path.join(root, "main.py"))
    w5main = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(w5main)
    with contextlib.redirect_stdout(io.StringIO()):
        rec = w5main.ask(question, mode="rag", max_turns=8, tag="hub-run")
    return rec.get("answer", ""), {"status": rec.get("status"),
                                   "turns": rec.get("turns"),
                                   "faithfulness": rec.get("faithfulness")}


def panyao():
    root = os.path.join(REPOS, "panyao", "week05", "panyao", "interview_matcher")
    sys.path.insert(0, os.path.join(root, "src"))
    os.chdir(root)
    from interview_matcher.week5 import rag_agent as w5
    with contextlib.redirect_stdout(io.StringIO()):
        r = w5.answer(question)
    return r.get("answer", ""), {"ok": r.get("ok"),
                                 "terminated_by": (r.get("trace") or {}).get("terminated_by")}


def chenhaoran():
    root = os.path.join(REPOS, "chenhaoran")
    sys.path.insert(0, root)
    os.chdir(root)
    import QA
    QA.DOCS_DIR = os.path.join(W5_ZHUO, "kb")  # 他的原始 docs 目录未随包提供，借王卓的团队文档
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        QA.CHUNKS = QA.load_chunks()
        QA.INDEX = QA.BM25Index(QA.CHUNKS)
        QA.run_agent(question)
    text = buf.getvalue()
    answer = ""
    for line in text.splitlines():
        if line.startswith("回答："):
            answer = line[len("回答："):].strip()
    return answer or text.strip()[-400:], {"raw_lines": len(text.splitlines())}


def yanglinlin():
    root = os.path.join(REPOS, "yanglinlin")
    answer, meta = run_cli([sys.executable, "rag_main.py", "ask", question], root)
    return answer, meta


def lijianyi():
    """Cairn 是知识库服务，没有 LLM，这里把检索结果原文当作回答返回。"""
    root = os.path.join(REPOS, "lijianyi", "w5_cairn")
    env = dict(os.environ, PYTHONPATH=os.path.join(root, "src"), PYTHONIOENCODING="utf-8")
    proc = subprocess.run(
        [sys.executable, "-m", "rtos_cairn", "search", question, "--platform", "br35"],
        cwd=root, capture_output=True, text=True, encoding="utf-8", env=env, timeout=120)
    out = (proc.stdout or "").strip() or (proc.stderr or "").strip()[-400:]
    return out, {"kind": "knowledge-base-retrieval", "rc": proc.returncode}


ADAPTERS = {"wangzhuo": wangzhuo, "yuyongjie": yuyongjie, "huofei": huofei,
            "xiewenhao": xiewenhao, "panyao": panyao, "chenhaoran": chenhaoran,
            "lijianyi": lijianyi, "yanglinlin": yanglinlin}

answer, meta = ADAPTERS[owner]()
emit(outfile, answer, owner=owner, week="W5", **meta)
