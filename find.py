# find_check.py — bir SAHA-PATCH JSON'undaki find metinlerini doğrular
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def check(patch_path: str):
    data = json.loads(Path(patch_path).read_text(encoding="utf-8"))
    for i, op in enumerate(data["operations"]):
        rel = op["file"]
        find = op.get("find", "")
        if not find:
            print(f"[{i}] find boş — atlandı"); continue
        path = ROOT / rel
        if not path.exists():
            print(f"[{i}] DOSYA YOK: {rel}"); continue
        text = path.read_text(encoding="utf-8")
        count = text.count(find)
        status = "TAMAM" if count == 1 else f"HATA ({count} kez)"
        print(f"[{i}] {status} — {rel}")
        if count != 1:
            # En yakın satırı göster
            needle = find.strip().splitlines()[0][:60]
            for n, line in enumerate(text.splitlines(), 1):
                if needle and needle in line:
                    print(f"    ~ satır {n}: {line!r}")
                    break
            else:
                print(f"    hiçbir satırda '{needle}' yok")

if __name__ == "__main__":
    check(sys.argv[1])