"""适配器公共小工具：读 env、写结果 JSON。"""
import json
import os
import sys

HUB = os.path.dirname(os.path.abspath(__file__))
_REPO_CANDIDATES = [
    os.path.join(os.path.dirname(HUB), "src-repos"),
    os.path.join(os.path.dirname(os.path.dirname(HUB)), "src-repos"),
]
REPOS = next((p for p in _REPO_CANDIDATES if os.path.isdir(p)), _REPO_CANDIDATES[0])


def load_env():
    """把 agent_hub/.env 里的模型配置展开成各家作业认得的六个别名。"""
    env_file = os.path.join(HUB, ".env")
    cfg = {}
    if os.path.exists(env_file):
        for line in open(env_file, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, _, v = line.partition("=")
                cfg[k.strip()] = v.strip()
    pairs = {
        "API_KEY": ["API_KEY", "LLM_API_KEY", "DEEPSEEK_API_KEY"],
        "BASE_URL": ["BASE_URL", "LLM_BASE_URL"],
        "MODEL": ["MODEL", "LLM_MODEL"],
    }
    for base, names in pairs.items():
        if cfg.get(base):
            for n in names:
                os.environ.setdefault(n, cfg[base])


def emit(outfile, answer, **meta):
    payload = {"answer": str(answer or ""), "meta": meta}
    with open(outfile, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)


def parse_args():
    return sys.argv[1], sys.argv[2]


def run_cli(cmd, cwd, timeout=240):
    """跑一份作业自带的 CLI，从输出里抠 ═ 分隔线之间的答案块（杨琳琳三份都用这个格式）。"""
    import re
    import subprocess
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True,
                       encoding="utf-8", env=env, timeout=timeout)
    out = p.stdout or ""
    blocks = re.findall(r"═{10,}\n(.*?)\n═{10,}", out, re.S)
    if blocks:
        return blocks[-1].strip(), {"rc": p.returncode}
    return out.strip()[-500:] or (p.stderr or "")[-500:], {"rc": p.returncode}


def install_xiewenhao_shim():
    """解文豪 week5/6 要 AgentLoop(tools=..., tool_executor=...)，
    但仓库里 week4 的 agent_loop 还是旧签名。提前把补好的版本塞进 sys.modules。"""
    import importlib.util
    w4 = os.path.join(REPOS, "xiewenhao", "week4-agent-loop")
    if w4 not in sys.path:
        sys.path.insert(0, w4)
    if "agent_loop" in sys.modules:
        return
    patch = os.path.join(HUB, "patches", "xiewenhao_v2", "agent_loop_v2.py")
    spec = importlib.util.spec_from_file_location("agent_loop", patch)
    mod = importlib.util.module_from_spec(spec)
    sys.modules["agent_loop"] = mod
    spec.loader.exec_module(mod)
