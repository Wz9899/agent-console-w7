"""W4 七份 Agent Loop 作业的统一适配器。
用法: python w4.py <owner_id> <question> <outfile>
"""
import contextlib
import io
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _common import REPOS, emit, load_env, run_cli  # noqa: E402

load_env()
owner, question, outfile = sys.argv[1], sys.argv[2], sys.argv[3]

def _homework(name, fallback):
    """优先用交接包里的 wangzhuo-homework/<name>，没有就退回本机绝对路径。"""
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    cand = os.path.join(root, "wangzhuo-homework", name)
    return cand if os.path.isdir(cand) else fallback



def wangzhuo():
    root = _homework("w4", r"C:\Users\user\Desktop\AI\agent-lab\W3\W4作业_高分示例")
    sys.path.insert(0, root)
    os.chdir(root)
    import agent_loop
    with contextlib.redirect_stdout(io.StringIO()):
        r = agent_loop.run_agent(question, verbose=True, trace=False)
    return r.get("answer", ""), {"ok": r.get("ok"), "stats": r.get("stats", {})}


def yuyongjie():
    root = os.path.join(REPOS, "xian-pioneers", "week-04", "yuyongjie", "LLM")
    sys.path.insert(0, os.path.join(root, "src"))
    os.chdir(root)
    import llm
    from agent import Agent
    client = llm.from_env()
    agent = Agent(client, live=False, verbose=False, stream=False)
    with contextlib.redirect_stdout(io.StringIO()):
        answer = agent.run(question)
    return answer, {"trace": len(getattr(agent, "trace", []) or [])}


def huofei():
    root = os.path.join(REPOS, "huofei", "w4_agent_loop")
    sys.path.insert(0, root)
    os.chdir(root)
    from llm import RealLLM
    from loop import AgentLoop
    llm_ = RealLLM(api_key=os.environ.get("LLM_API_KEY"),
                   base_url=os.environ.get("LLM_BASE_URL"),
                   model=os.environ.get("LLM_MODEL"))
    with contextlib.redirect_stdout(io.StringIO()):
        res = AgentLoop(llm=llm_).run(question)
    return res.answer, {"stop_reason": res.stop_reason, "rounds": res.rounds,
                        "tool_calls": res.tool_calls, "success": res.success}


def yanglinlin():
    root = os.path.join(REPOS, "yanglinlin")
    answer, meta = run_cli([sys.executable, "main.py", "--engine", "loop", "-q", question], root)
    return answer, meta


def xiewenhao():
    root = os.path.join(REPOS, "xiewenhao", "week4-agent-loop")
    sys.path.insert(0, root)
    os.chdir(root)
    import main as w4main
    with contextlib.redirect_stdout(io.StringIO()):
        rec = w4main.run_and_save(question, 8, "hub-run")
    return rec.get("answer", ""), {"status": rec.get("status"), "turns": rec.get("turns")}


def panyao():
    root = os.path.join(REPOS, "panyao", "week04", "panyao", "interview_matcher")
    sys.path.insert(0, os.path.join(root, "src"))
    os.chdir(root)
    from interview_matcher.week4 import agent_loop
    with contextlib.redirect_stdout(io.StringIO()):
        r = agent_loop.run(question)
    return r.get("answer", ""), {"ok": r.get("ok"),
                                 "terminated_by": (r.get("trace") or {}).get("terminated_by")}


def chenhaoran():
    root = os.path.join(REPOS, "chenhaoran")
    sys.path.insert(0, root)
    os.chdir(root)
    import loop as chloop
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        chloop.run_agent(question)
    text = buf.getvalue()
    answer = ""
    for line in text.splitlines():
        if line.startswith("回答："):
            answer = line[len("回答："):].strip()
    return answer or text.strip()[-400:], {"raw_lines": len(text.splitlines())}


def lijianyi():
    root = os.path.join(REPOS, "lijianyi", "w4_bugfixloop")
    sys.path.insert(0, root)
    os.chdir(root)
    import agent_loop as lj
    import llm as ljllm
    task = {"goal": question, "max_rounds": 5, "max_tool_calls": 12}
    client = ljllm.build_client("real")
    with contextlib.redirect_stdout(io.StringIO()):
        result = lj.run_agent_loop(task, client, 5, 12)
    summary = result.get("summary", {})
    final = next((t["parsed"] for t in reversed(result.get("trace", []))
                  if t.get("kind") == "final" and t.get("parsed")), None)
    if final:
        rc = final.get("root_cause", {})
        answer = (f"status={final.get('status')} | trigger={rc.get('trigger','')} | "
                  f"mechanism={rc.get('mechanism','')} | boundary={rc.get('boundary','')} | "
                  f"evidence={' ; '.join(final.get('evidence', []))}")
    else:
        answer = json.dumps(summary, ensure_ascii=False)
    return answer, {"summary": summary, "has_final": bool(final)}


ADAPTERS = {"wangzhuo": wangzhuo, "yuyongjie": yuyongjie, "huofei": huofei,
            "xiewenhao": xiewenhao, "panyao": panyao, "chenhaoran": chenhaoran,
            "lijianyi": lijianyi, "yanglinlin": yanglinlin}

answer, meta = ADAPTERS[owner]()
emit(outfile, answer, owner=owner, week="W4", **meta)
