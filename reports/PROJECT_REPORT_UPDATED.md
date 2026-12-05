# RetailShield AI: Project Report

**Enterprise Systems, BSIT F23.** Group **[No.]**: **[names, roll numbers]**. Submitted to **[teacher]** on **[date]**.

> Fill in the parts marked **[ ]**. Add a screenshot where it says 📷. Your own words are best: the teacher will ask each member to explain the system.

## 1. Introduction

RetailShield AI is a web-based inventory and sales system for a retail chain with several branches (Lahore, Karachi, Islamabad). All branches share one database, but each branch can only see and change its own data. The system is built with security in mind: hashed passwords, a login lockout, role checks on the server, read-only audit logs, and verified backups.

## 2. The old system (before this semester)

**[Describe what you had at the start, e.g. "a single-branch product list with no login roles, no logs and no backups".]**

| Area | Old system | Problem |
|---|---|---|
| Branches | **[ ]** | **[ ]** |
| Users and roles | **[ ]** | **[ ]** |
| Logs | **[ ]** | **[ ]** |
| Backups | **[ ]** | **[ ]** |
| Security | **[ ]** | **[ ]** |

## 3. What we changed (requirements and how we met them)

| # | Teacher requirement | How RetailShield meets it | Proof |
|---|---|---|---|
| 1 | Shared database with branch_id + ER diagram | One SQLite database; Product, Sale, StockTransfer, PurchaseOrder, Profile and AuditLog all have a branch link | `ER_DIAGRAM.png` 📷 |
| 2 | Super Admin adds branches and Branch Admins; Branch Admin adds own-branch users; no cross-branch data | Branches page, Users page; server forces the Branch Admin's own branch; other branches' ids return 404 | 📷 Users page |
| 3 | At least 2 new modules | Stock Transfers, Procurement, Sales, Online Shop + Orders + Payments, Reports, Notifications, Security Center | 📷 each page |
| 4 | Backup Now, automatic daily backup stored separately, working restore | Backups page; `daily_backup.bat` + Task Scheduler; files in `RetailShield\backups` with SHA-256 | 📷 Backups page |
| 5 | Logs of logins, add/edit/delete, backups and restores, with date, user, branch and IP; only the Super Admin can view them, and nobody can edit them | Audit Logs page (Super Admin only); SQLite triggers block UPDATE/DELETE | 📷 Audit Logs |
| 6 | Hashed passwords, SQLi/XSS protection, server-side role checks, login lock | See section 6 and the Defender Report | Attack results |
| 7 | Attack the assigned group (3+ attacks) + attacker and defender reports | 5 attacks + insider attack; 49/49 blocked; Security Center self-check | `ATTACKER_REPORT.md`, `DEFENDER_REPORT.md` |

## 4. System design

* **Architecture:** React website (port 5173), then a JSON REST API (Django REST Framework, token login, port 8000), then a SQLite database. Backups are kept in a separate folder.
* **Roles:**
  * **Super Admin:** everything.
  * **Branch Admin:** own branch, staff users, approvals, logs.
  * **Staff:** own branch's products, sales, transfers and orders.
  * **Customer:** registers online and uses the shop, cart, own orders and own addresses only.
* **ER diagram:** 📷 `ER_DIAGRAM.png`. Explain the main links: Branch has many Products; a Product has many Sales; a User has one Profile (role + branch).

## 5. Modules

### 5.1 Stock Transfers

A branch sends stock to another branch. The receiving branch accepts or rejects it, and stock moves only when it is received. 📷

### 5.2 Procurement

Suppliers and purchase orders. Staff create an order, the admin approves it, and on receive the stock goes up. 📷

### 5.3 Sales

A cashier records a sale and the stock goes down. The price is taken from the server. Revenue and profit are shown on the Dashboard. 📷

### 5.4 Online shop, orders and payments

* Customers register, choose a branch, add products to the cart, and check out.
* Staff move each order forward: pending, confirmed, packed, shipped, delivered.
* Admins can cancel an order or give a refund. Both need a reason.
* Every payment and refund has a reference number and can't be edited. 📷

### 5.5 Catalog, company and inventory history

* Categories, product photos, the company profile, and branch address, phone and open/closed status.
* Every stock change is saved with the balance after it. 📷

### 5.6 Reports and notifications

* 11 reports, each filtered by the user's branch, with CSV export and Print/PDF.
* The notification bell shows new orders, low stock, transfers, backups and security alerts. 📷

### 5.7 Security Center

* **Monitoring:** failed logins, locked accounts and suspicious IP addresses.
* **Self-check:** about 18 real tests against our own server, saved with evidence.
* **Incident records:** what happened and how we recovered. 📷

## 6. Security

**[Copy the table from DEFENDER_REPORT section 1, and add one sentence each on why it matters.]**

## 7. Backup and restore

* How a backup is made (SQLite online backup) and why it goes in a separate folder.
* What the SHA-256 check is.
* Why we make a "prerestore" safety copy.
* Why logs survive a restore.
* The restore fix we made after our own attack test.

📷 Backups page, and the log rows for BACKUP_CREATE and RESTORE_COMPLETED.

## 8. Attack and defence summary

**[Summary table from the Attacker Report, plus 3-4 lines on the "attack then restore" demo.]**

## 9. Screenshots

1. Login page
2. Dashboard (light and dark mode)
3. Products
4. Sales
5. Transfers
6. Procurement
7. Users
8. Branches
9. Audit Logs
10. Backups
11. Attack terminal output
12. Logs after the attack
13. Shop, Cart and My orders (customer)
14. Online Orders and Payments (staff)
15. Reports
16. Security Center (self-check results)
17. Notification bell

## 10. Conclusion and future work

**[What you learned.]**

Future work:
* PostgreSQL
* HTTPS
* Two-factor login
* An AI chatbot for stock questions
* A mobile app
* Odoo integration

## Appendix: test logins

See `README.md`. All demo passwords are `Demo@Shield2026`. All data is dummy data.
