<<<<<<< HEAD
# RetailShield AI

RetailShield AI is a multi-branch retail management system. It started as a single-shop inventory app and was turned into an enterprise system where several branches work on one shared database, each branch sees only its own data, and every important action is logged and can be recovered from a backup.

Enterprise Systems semester project, BSIT F23
Group [No.]: [member names and roll numbers]

Live version: https://retailshield-ai.vercel.app

## What the system does

**Branches and people**
- The Super Admin creates branches and Branch Admins.
- A Branch Admin creates staff for their own branch only.
- Customers sign up on the website and shop online.
- A user can never see or change another branch's data. This is checked on the server for every request.

**Business modules**
- Products and stock: cost and sale price, stock levels, low-stock alerts, categories and photos.
- Stock Transfers: one branch sends stock to another. Stock moves only when the receiving branch accepts it.
- Procurement: suppliers and purchase orders. Stock goes up when an order is received.
- Sales: cashiers record sales and stock goes down automatically.
- Online shop: cart, checkout (cash on delivery, bank transfer or demo card) and order history for customers.
- Orders and payments: staff move orders from pending to delivered. Admins can cancel or refund with a reason.
- Reports: 11 reports with CSV export and print.
- Notifications for new orders, low stock, transfers, backups and security alerts.

**Security and recovery**
- Hashed passwords, strong password rules, and a 15-minute lockout after 5 wrong passwords.
- Role and branch checks on the server, so hiding a button is never the only protection.
- Protection against SQL injection, XSS and price tampering.
- An audit log of logins, changes, sales, backups and restores, with date, user, branch and IP address. Only the Super Admin can read it, and database triggers stop anyone from editing or deleting it.
- Backup Now, an automatic daily backup in a separate folder, a SHA-256 check, and a safe restore.
- A Security Center with failed-login monitoring, a built-in self-check and incident records.

## Technology

| Part | Used |
|---|---|
| Backend | Python, Django 6.1, Django REST Framework (token login) |
| Frontend | React, TypeScript, Vite |
| Database | SQLite on the laptop, PostgreSQL (Neon) on the live website |
| Hosting | Vercel |
| Attack tool | Python standard library only |

## Running it on Windows

You need Python 3.12 or newer and Node.js 20 or newer.

Backend (first terminal):

```
cd RetailShield\backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Frontend (second terminal):

```
cd RetailShield\frontend
npm install
npm run dev
```

Then open http://localhost:5173 and log in with your Super Admin account.

To fill the system with sample data, run `python manage.py reset_demo` in the backend folder. To clear everything except the Super Admin, branches and products, run `python manage.py clean_start`.

Daily automatic backup (optional):

```
schtasks /create /tn "RetailShield Daily Backup" /tr "C:\Users\hp\RetailShield\backend\daily_backup.bat" /sc hourly /f
```

The task runs every hour but only makes one backup per day.

## Test logins

All test accounts use the password `Demo@Shield2026`. All data is dummy data.

| Role | Username | What they can do |
|---|---|---|
| Super Admin | (given separately) | Everything: branches, all users, backups, audit logs |
| Branch Admin | `islamabad_admin` | Own branch: staff, products, approvals, orders |
| Staff | `lahore_staff` | Own branch: products, sales, transfers, orders |
| Staff | `karachi_staff` | Own branch: products, sales, transfers, orders |
| Customer | `ali_raza` | Online shop, cart, own orders and addresses |

Users can also log in with their email address. On the laptop, password-reset emails are saved as files in `RetailShield\sent_emails`.

## Attack tests

```
cd RetailShield\attack
python retailshield_attack.py
python retailshield_attack.py --damage
```

The first command runs 49 tests in 5 attacks (password guessing, SQL injection, XSS, broken access control and the online shop). All 49 were blocked. The second command is an insider attack with a stolen admin password, used in the demo to show detection in the audit log and recovery from a backup.

The tool only runs against this computer, or a private lab machine with `--lab`. It must only be used on systems we are allowed to test (PECA 2016). Full results are in `reports/ATTACKER_REPORT.md` and `reports/DEFENDER_REPORT.md`.

## Folder layout

```
RetailShield/
  backend/     Django project (core) and app (inventory)
  frontend/    React website
  attack/      attack tool
  reports/     project report, ER diagram, attacker and defender reports
  backups/     backup files (made by the system, kept apart from the code)
```

## Database

One shared database. Every business table is linked to a branch. The ER diagram is in `reports/ER_DIAGRAM.png`.

Main tables: Company, Branch, User and Profile (role and branch), Customer and Address, Category, Product, StockMovement, Sale, StockTransfer, Supplier, PurchaseOrder, CartItem, Order, Payment, Notification, AuditLog, SecurityTest and Incident.

The database file, backups and emails are not uploaded to GitHub because they can contain personal data. The submission zip includes the database, as the project brief requires.
=======
# RetailShield-
>>>>>>> 4b21371be621ffb88284189fce32e2441066792c
