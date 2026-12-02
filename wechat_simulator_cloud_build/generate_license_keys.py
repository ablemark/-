#!/usr/bin/env python3
"""
微聊工坊 ChatStudio - 离线激活码（Pro / Max 卡密）批量生成工具
用法示例：
  python3 generate_license_keys.py --tier pro --count 20 --type perm   # 20个 永久 Pro
  python3 generate_license_keys.py --tier max --count 10 --type perm   # 10个 永久 Max（含API+模板+反导）
  python3 generate_license_keys.py --tier max --count 50 --type days --days 30 --out max_30d.txt
"""
import argparse, datetime, random

LICENSE_SECRET = "CSPRO_STUDIO_2026_V4_SALT"

def imul32(a, b):
    return ((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF)) & 0xFFFFFFFF

def to_base36(n):
    chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    if n == 0:
        return "0"
    out = []
    while n > 0:
        n, r = divmod(n, 36)
        out.append(chars[r])
    return "".join(reversed(out))

def compute_sig(payload_str):
    h1, h2 = 2166136261, 0x811c9dc5
    raw = payload_str + "|" + LICENSE_SECRET
    for i, ch in enumerate(raw):
        c = ord(ch)
        h1 = imul32(h1 ^ c, 16777619)
        h2 = imul32(h2 ^ (c * 31 + i), 2246822519)
    a = to_base36(h1).rjust(6, "0")[:4]
    b = to_base36(h2).rjust(6, "0")[:4]
    return (a + b)[:6]

def make_key(tier="pro", exp_tag="PERM"):
    prefix = "CSMAX" if tier == "max" else "CSPRO"
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    nonce = "".join(random.choice(alphabet) for _ in range(6))
    payload = f"{prefix}-{exp_tag}-{nonce}"
    return f"{payload}-{compute_sig(payload)}"

def main():
    ap = argparse.ArgumentParser(description="微聊工坊 ChatStudio 离线激活码生成器 (Pro / Max)")
    ap.add_argument("--tier", choices=["pro", "max"], default="pro", help="pro=创作者Pro, max=工作室Max")
    ap.add_argument("--count", type=int, default=10, help="生成数量")
    ap.add_argument("--type", choices=["perm", "days"], default="perm", help="perm=永久卡, days=按天有效")
    ap.add_argument("--days", type=int, default=30, help="有效天数（--type days 时生效）")
    ap.add_argument("--out", type=str, default="", help="可选：导出到文本文件（可直接导入发卡平台）")
    args = ap.parse_args()

    if args.type == "perm":
        exp_tag = "PERM"
    else:
        exp_dt = datetime.date.today() + datetime.timedelta(days=args.days)
        exp_tag = exp_dt.strftime("%Y%m%d")

    keys = [make_key(args.tier, exp_tag) for _ in range(args.count)]
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write("\n".join(keys) + "\n")
        print(f"已导出 {len(keys)} 个 {args.tier.upper()} 激活码到 {args.out}")
    else:
        for k in keys:
            print(k)

if __name__ == "__main__":
    main()
