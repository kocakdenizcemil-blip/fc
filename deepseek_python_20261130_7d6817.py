# saha_patch.py
import json, shutil, sys, time, tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, scrolledtext, ttk

ROOT = Path(__file__).resolve().parent
BACKUP_DIR = ROOT / "backups"
ALLOWED_DIRS = ("src/", "tests/", "public/")
ALLOWED_FILES = ("package.json", "index.html", "vite.config.js", "playwright.config.js",
                 "README.md", "PROJE_VIZYONU.md", "ASSET_CREDITS.md")

def is_allowed(rel: str) -> bool:
    rel = rel.replace("\\", "/")
    if rel in ALLOWED_FILES:
        return True
    return any(rel.startswith(d) for d in ALLOWED_DIRS)

def load_patch(text: str) -> dict:
    data = json.loads(text)
    if data.get("version") != 1:
        raise ValueError("version 1 olmalı")
    ops = data.get("operations")
    if not isinstance(ops, list) or not ops:
        raise ValueError("operations boş olamaz")
    return data

def _nearest_hint(text: str, find: str) -> str:
    needle = find.strip().splitlines()[0][:60] if find.strip() else ""
    if not needle:
        return "    (boş find)"
    for n, line in enumerate(text.splitlines(), 1):
        if needle in line:
            return f"    ~ satır {n}: {line!r}"
    return f"    hiçbir satırda {needle!r} yok"

def validate_ops(root: Path, ops: list[dict]) -> tuple[list[str], dict[str, str]]:
    """find.py ile aynı çıktıyı üretir. Ayrıca işlem sonrası içerikleri döndürür."""
    errors: list[str] = []
    contents: dict[str, str] = {}
    for i, op in enumerate(ops):
        rel = op.get("file", "")
        action = op.get("action")
        if not is_allowed(rel):
            errors.append(f"[{i}] İZİN YOK — {rel}")
            continue
        path = root / rel
        if rel not in contents:
            contents[rel] = path.read_text(encoding="utf-8") if path.exists() else ""
        text = contents[rel]
        find = op.get("find", "")
        if action in ("replace", "insert_before", "insert_after", "delete"):
            if not find:
                errors.append(f"[{i}] HATA (boş find) — {rel}")
                continue
            count = text.count(find)
            if count != 1:
                msg = f"[{i}] HATA ({count} kez) — {rel}\n{_nearest_hint(text, find)}"
                errors.append(msg)
                continue
            if action == "replace":
                contents[rel] = text.replace(find, op.get("with", ""), 1)
            elif action == "insert_before":
                contents[rel] = text.replace(find, op.get("with", "") + find, 1)
            elif action == "insert_after":
                contents[rel] = text.replace(find, find + op.get("with", ""), 1)
            elif action == "delete":
                contents[rel] = text.replace(find, "", 1)
            print(f"[{i}] TAMAM — {rel}")
        else:
            errors.append(f"[{i}] BİLİNMEYEN ACTION — {action} — {rel}")
            continue
    return errors, contents

def apply_ops(root: Path, ops: list[dict]) -> list[str]:
    contents: dict[str, str] = {}
    for op in ops:
        rel = op["file"]; action = op["action"]
        path = root / rel
        if rel not in contents:
            contents[rel] = path.read_text(encoding="utf-8") if path.exists() else ""
        text = contents[rel]
        find = op.get("find", "")
        if action == "replace":
            contents[rel] = text.replace(find, op.get("with", ""), 1)
        elif action == "insert_before":
            contents[rel] = text.replace(find, op.get("with", "") + find, 1)
        elif action == "insert_after":
            contents[rel] = text.replace(find, find + op.get("with", ""), 1)
        elif action == "delete":
            contents[rel] = text.replace(find, "", 1)
    written = []
    for rel, content in contents.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        written.append(rel)
    return written

def backup(root: Path, rels: list[str]) -> Path:
    stamp = time.strftime("%Y%m%d-%H%M%S")
    target = BACKUP_DIR / stamp
    target.mkdir(parents=True, exist_ok=True)
    for rel in rels:
        src = root / rel
        if src.exists():
            dst = target / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
    return target

class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("SAHA Patch Uygulayıcı")
        self.geometry("1100x760")
        self._build()

    def _build(self):
        top = ttk.Frame(self, padding=8); top.pack(fill="x")
        ttk.Label(top, text="SAHA-PATCH JSON (yapıştır):").pack(anchor="w")
        self.text = scrolledtext.ScrolledText(top, height=18, wrap="none")
        self.text.pack(fill="both", expand=True, pady=4)
        bar = ttk.Frame(top); bar.pack(fill="x")
        ttk.Button(bar, text="Dosyadan Yükle", command=self.load_file).pack(side="left")
        ttk.Button(bar, text="Doğrula (find.py)", command=self.preview).pack(side="left", padx=4)
        ttk.Button(bar, text="Uygula", command=self.apply).pack(side="left", padx=4)
        self.log = scrolledtext.ScrolledText(self, height=16, wrap="word")
        self.log.pack(fill="both", expand=True, padx=8, pady=(0, 8))

    def _log(self, msg):
        self.log.insert("end", msg + "\n"); self.log.see("end")

    def load_file(self):
        path = filedialog.askopenfilename(filetypes=[("JSON", "*.json"), ("Tümü", "*.*")])
        if not path: return
        self.text.delete("1.0", "end")
        self.text.insert("end", Path(path).read_text(encoding="utf-8"))

    def _parse(self):
        try:
            return load_patch(self.text.get("1.0", "end"))
        except Exception as exc:
            messagebox.showerror("JSON hatası", str(exc)); return None

    def preview(self):
        patch = self._parse()
        if not patch: return
        self._log("— Doğrulama (find.py) —")
        errors, _ = validate_ops(ROOT, patch["operations"])
        if errors:
            for e in errors:
                print(e)
                self._log(e)
            self._log(f"SONUÇ: {len(errors)} hata. Uygulanmadı.")
        else:
            self._log(f"SONUÇ: {len(patch['operations'])} işlem TAMAM. Uygulanabilir.")
        print("— Doğrulama bitti —")

    def apply(self):
        patch = self._parse()
        if not patch: return
        self._log("— Doğrulama (find.py) —")
        errors, _ = validate_ops(ROOT, patch["operations"])
        if errors:
            for e in errors:
                print(e)
                self._log(e)
            self._log(f"SONUÇ: {len(errors)} hata. Dosyalar değiştirilmedi.")
            print("— Doğrulama bitti: HATA —")
            messagebox.showerror("Doğrulama", "Hatalar var, uygulanmadı. Terminal/log'a bakın.")
            return
        files = sorted({op["file"] for op in patch["operations"]})
        if not messagebox.askyesno("Onay", f"{len(patch['operations'])} işlem, {len(files)} dosya. Uygula?"): return
        try:
            b = backup(ROOT, files)
            self._log(f"Yedek: {b}")
            written = apply_ops(ROOT, patch["operations"])
            self._log("Yazıldı: " + ", ".join(written))
            self._log("TAMAM")
            print("— Uygulama bitti: TAMAM —")
        except Exception as exc:
            self._log("HATA: " + str(exc))
            print("HATA:", exc)
            messagebox.showerror("Hata", str(exc))

if __name__ == "__main__":
    App().mainloop()