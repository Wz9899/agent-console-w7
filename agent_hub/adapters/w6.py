"""W6 Workflow Graph 作业的统一适配器。
用法: python w6.py <owner_id> <question> <outfile>
"""
import contextlib
import io
import json
import os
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

W6_ZHUO = _homework("w6", r"C:\Users\user\Desktop\AI\agent-lab\W6\workflow-graph")


def wangzhuo():
    sys.path.insert(0, W6_ZHUO)
    os.chdir(W6_ZHUO)
    import rag_graph
    with contextlib.redirect_stdout(io.StringIO()):
        r = rag_graph.run_graph_agent(question, verbose=True, trace=False)
    return r.get("answer", ""), {"node_path": r.get("node_path"), "stop": r.get("stop")}


def yuyongjie():
    root = os.path.join(REPOS, "xian-pioneers", "week-06", "yuyongjie")
    sys.path.insert(0, os.path.join(root, "src"))
    os.chdir(root)
    import engine
    import llm
    client = llm.from_env(os.path.join(root, ".env"))
    agent = engine.create_agent(client, engine="graph", live=False, verbose=False, stream=False)
    with contextlib.redirect_stdout(io.StringIO()):
        answer = agent.run(question)
    return answer, {"engine": "graph", "trace": len(getattr(agent, "trace", []) or [])}


def huofei():
    root = os.path.join(REPOS, "huofei", "w6_workflow_graph")
    w5 = os.path.join(REPOS, "huofei", "w5_agentic_rag")
    sys.path.insert(0, root)
    sys.path.append(w5)
    os.chdir(root)
    import runner as r6
    import llm as w5llm
    from graph import build_graph, default_config
    from nodes import Budget
    llm_ = w5llm.RealLLM(api_key=os.environ.get("LLM_API_KEY"),
                         base_url=os.environ.get("LLM_BASE_URL"),
                         model=os.environ.get("LLM_MODEL"))
    with contextlib.redirect_stdout(io.StringIO()):
        app = build_graph(llm_, budget=Budget(max_steps=4),
                          checkpointer=r6.make_checkpointer(), require_approval=False)
        # 每次用新 thread_id：否则 SQLite checkpointer 会复用上一次的状态
        import uuid
        out = app.invoke({"question": question},
                         {"configurable": {"thread_id": f"hub-{uuid.uuid4().hex[:8]}"},
                          **default_config()})
    final = out.get("final") or {}
    return final.get("answer", ""), {"stop_reason": out.get("stop_reason"),
                                     "abstain": final.get("abstain"),
                                     "llm_calls": out.get("llm_calls")}


def panyao():
    root = os.path.join(REPOS, "panyao", "week06", "panyao", "interview_matcher")
    sys.path.insert(0, os.path.join(root, "src"))
    os.chdir(root)
    from interview_matcher.week6.graph import build_graph
    with contextlib.redirect_stdout(io.StringIO()):
        app = build_graph("matcher", max_steps=5)
        out = app.invoke({"question": question, "profile": "matcher", "model": None},
                         config={"recursion_limit": 5 * 8 + 10})
    return (out.get("answer") or ""), {"terminated_by": out.get("terminated_by")}


def chenhaoran():
    root = os.path.join(REPOS, "chenhaoran")
    sys.path.insert(0, root)
    os.chdir(root)
    import rag_workflow as rw
    rw.DOCS_DIR = os.path.join(_homework("w5", r"C:\Users\user\Desktop\AI\agent-lab\W5\RAG知识问答"), "kb")
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        rw.CHUNKS = rw.load_chunks()
        rw.INDEX = rw.BM25Index(rw.CHUNKS)
        st = rw.app.invoke({"messages": [{"role": "system", "content": rw.SYSTEM_PROMPT},
                                          {"role": "user", "content": question}],
                             "searched_queries": [], "last_hit_keys": [], "rounds": 0,
                             "converged": False})
    text = buf.getvalue()
    answer = ""
    for m in reversed(st.get("messages") or []):
        if m.get("role") == "assistant" and m.get("content"):
            answer = m["content"]
            break
    return answer or text.strip()[-400:], {"raw_lines": len(text.splitlines()),
                                            "rounds": st.get("rounds")}


def yanglinlin():
    root = os.path.join(REPOS, "yanglinlin")
    answer, meta = run_cli(
        [sys.executable, "main.py", "--engine", "graph", "--plan", "-q", question], root)
    return answer, meta


def xiewenhao():
    """week6-planning-agent 依赖 week4/week5 的目录，并且要 AgentLoop v2 签名（走 shim）。"""
    root = os.path.join(REPOS, "xiewenhao", "week6-planning-agent")
    sys.path.insert(0, root)
    sys.path.append(os.path.join(REPOS, "xiewenhao", "week5-rag-agent"))
    sys.path.append(os.path.join(REPOS, "xiewenhao", "week4-agent-loop"))
    os.chdir(root)
    install_xiewenhao_shim()
    import importlib.util
    spec = importlib.util.spec_from_file_location("xwh_w6_main", os.path.join(root, "main.py"))
    w6main = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(w6main)
    with contextlib.redirect_stdout(io.StringIO()):
        rec = w6main.ask(question, mode="plan", tag="hub-run")
    return rec.get("answer", ""), {"status": rec.get("status"),
                                   "faithfulness": rec.get("faithfulness"),
                                   "plan": rec.get("plan")}


ADAPTERS = {"wangzhuo": wangzhuo, "yuyongjie": yuyongjie, "huofei": huofei,
            "panyao": panyao, "chenhaoran": chenhaoran, "xiewenhao": xiewenhao,
            "yanglinlin": yanglinlin}

answer, meta = ADAPTERS[owner]()
emit(outfile, answer, owner=owner, week="W6", **meta)
