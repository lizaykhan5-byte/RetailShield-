import sys
import zipfile
from pathlib import Path

PROJECT = "RetailShieldAI"
SKIP_FOLDERS = {"venv", ".venv", "node_modules", "__pycache__", ".git", "dist", "sent_emails", "backups"}
SKIP_FILES = {".env"}

if len(sys.argv) != 2 or not sys.argv[1].isdigit():
    sys.exit("Write your group number, e.g.:  python make_submission.py 7")

root = Path(__file__).resolve().parent
name = f"Group{sys.argv[1]}_{PROJECT}_F23.zip"
target = root.parent / name

count = 0
with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
    for path in sorted(root.rglob("*")):
        parts = set(path.relative_to(root).parts)
        if parts & SKIP_FOLDERS or path.name in SKIP_FILES or not path.is_file():
            continue
        if path.name.startswith("attack_results_"):
            continue
        z.write(path, Path("RetailShield") / path.relative_to(root))
        count += 1

must_have = ["README.md", "backend/db.sqlite3", "backend/manage.py", "frontend/package.json",
             "attack/retailshield_attack.py"]
missing = [m for m in must_have if not (root / m).exists()]
print(f"Made {target}  ({count} files, {target.stat().st_size / 1_048_576:.1f} MB)")
if missing:
    print("WARNING, these are missing:", ", ".join(missing))
reports = list((root / "reports").glob("*")) if (root / "reports").exists() else []
print(f"Reports folder: {len(reports)} files" + ("" if reports else "  <- add your report, ER diagram and screenshots!"))
