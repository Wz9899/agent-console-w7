"""冒烟自测：把 manifest 里的每个智能体各问一句，打印答案摘要与耗时。

    python selftest.py            # 全跑
    python selftest.py w4         # 只跑某个 adapter 的
"""
import sys
import time

from hub import invoke, load_manifest

QUESTION = "23 乘以 47 等于多少？"


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    agents = load_manifest()["agents"]
    ok = fail = 0
    for aid, spec in agents.items():
        if only and spec["adapter"] != only:
            continue
        r = invoke(aid, QUESTION)
        head = " ".join(r["answer"].split())[:90] if r["answer"] else r.get("error", "")[-120:]
        if r["ok"] and r["answer"]:
            ok += 1
            print(f"[ok]   {aid:<16} {r['elapsed_ms']/1000:5.1f}s  {head}")
        else:
            fail += 1
            print(f"[FAIL] {aid:<16} {r['elapsed_ms']/1000:5.1f}s  {head}")
    print(f"--- {ok} ok / {fail} fail ---")


if __name__ == "__main__":
    t0 = time.time()
    main()
    print(f"总计 {time.time() - t0:.1f}s")
