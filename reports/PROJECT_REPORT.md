# RetailShield AI: Project Report

Enterprise Systems, BSIT F23
Group [No.]

Group members:
- Aatka Mustafa, 1079, BSIT/FOC/F23/A
- Sumaira Bibi, 1063, BSIT/FOC/F23/A
- Aleeza Muqadas, 1013, BSIT/FOC/F23/A

Submitted to: Sir Abid Jameel
December 2026

## 1. Introduction

RetailShield AI is a web-based inventory, sales and online shop system for a retail chain with several branches. All branches share one database, but each branch can only see and change its own data. Security was part of the design from the start: hashed passwords, login lockout, role checks on the server, an audit log that cannot be edited, and verified backups.

The system runs on a laptop with SQLite, and a live copy runs on Vercel with a PostgreSQL database: https://retailshield-ai.vercel.app

## 2. The old system

Our old system was a simple e-commerce website for one store. Customers could see products and place orders, and one admin managed everything. It had no branches, no staff roles, no audit logs, no backups and only basic security. It was built with Node.js, Express and MongoDB. Its code and screenshots are in the `old_system` folder.

| Area | Old system | Problem |
|---|---|---|
| Branches | One online store only | Could not run more than one location |
| Users and roles | Customers and one admin login | No control over who can do what |
| Logs | None | No way to see who changed something |
| Backups | None | Data lost if the file is damaged or deleted |
| Security | Basic | No lockout, no server-side checks |

## 3. Requirements and how we met them

| # | Requirement | How RetailShield meets it |
|---|---|---|
| 1 | Shared database with branches, ER diagram | One database. Products, sales, transfers, purchase orders, users and logs are all linked to a branch. See `ER_DIAGRAM.png`. |
| 2 | Super Admin adds branches and Branch Admins, Branch Admin adds own-branch users, no cross-branch data | Branches and Users pages. The server always uses the Branch Admin's own branch, and other branches' records return 404. |
| 3 | At least 2 new modules | Stock Transfers and Procurement, plus Sales, Online Shop, Orders and Payments, Reports, Notifications and Security Center. |
| 4 | Backup Now, automatic daily backup in a separate folder, working restore | Backups page, `daily_backup.bat` with Windows Task Scheduler, files in `RetailShield\backups` with a SHA-256 check. |
| 5 | Logs of logins, changes, backups and restores, with date, user, branch and IP. Only Super Admin can view, nobody can edit | Audit Logs page for Super Admin only. Database triggers block UPDATE and DELETE on the log table. |
| 6 | Hashed passwords, SQL injection and XSS protection, server-side checks, login lock | See section 6 and the Defender Report. |
| 7 | Attack tool with at least 3 attacks, attacker and defender reports | 5 attacks with 49 tests plus an insider attack. All 49 blocked. See the Attacker and Defender Reports. |

## 4. System design

- Architecture: React website → REST API (Django REST Framework, token login) → database. Backups are kept in a separate folder.
- Roles:
  - Super Admin: everything.
  - Branch Admin: own branch, its staff, approvals and orders.
  - Staff: own branch's products, sales, transfers and orders.
  - Customer: signs up online and uses the shop, cart, own orders and own addresses.
- ER diagram: `ER_DIAGRAM.png`. A branch has many products, a product has many sales, and every user has one profile that holds their role and branch.

## 5. Modules

**Stock Transfers.** A branch sends stock to another branch. The receiving branch accepts or rejects it, and stock only moves when it is accepted.

**Procurement.** Suppliers and purchase orders. Staff create an order, the admin approves it, and the stock goes up when it is received.

**Sales.** A cashier records a sale and the stock goes down. The price always comes from the server. Revenue and profit appear on the dashboard.

**Online shop, orders and payments.** Customers sign up, choose a branch, add products to the cart and check out. Staff move each order through pending, confirmed, packed, shipped and delivered. Admins can cancel or refund an order, and both need a reason. Payments cannot be edited.

**Catalog and inventory history.** Categories, product photos, company profile, and branch address, phone and open or closed status. Every stock change is saved with the balance after it.

**Reports and notifications.** 11 reports filtered by branch, with CSV export and print. A notification bell shows new orders, low stock, transfers, backups and security alerts.

**Security Center.** Shows failed logins, locked accounts and suspicious IP addresses, runs a self-check of 17 security tests, and keeps incident records.

## 6. Security

| Protection | Why it matters |
|---|---|
| Hashed passwords | Even if the database is stolen, the passwords cannot be read. |
| Lockout after 5 wrong passwords | Stops password guessing. |
| Login rate limit | Stops one computer from sending thousands of login attempts. |
| Django ORM | User input is never run as SQL, so SQL injection does not work. |
| `<` and `>` blocked, CSP header | Stops attackers from saving script code that runs in other people's browsers. |
| Server-side role and branch checks | Users cannot reach other branches' data even by changing the URL. |
| Prices set by the server | Customers and staff cannot change the price they pay. |
| Locked audit log | Nobody can hide what they did. |
| Verified backups | Data can be recovered after an attack or a mistake. |

## 7. Backup and restore

- A backup is a full copy of the SQLite database, made with SQLite's online backup so the system keeps running. It is saved in a separate `backups` folder so that deleting the project does not delete the backups.
- Each backup has a SHA-256 checksum. Before a restore, the system checks that the file has not been changed or damaged.
- Before every restore, the system saves a safety copy of the current database, so a wrong restore can be undone.
- Audit log rows are carried forward on restore, so evidence of an attack is never lost.
- After our own attack test, we fixed the restore so it keeps current passwords and blocked accounts, and logs everyone out.

On the live website, the PostgreSQL provider (Neon) keeps automatic backups, so Backup and Restore are shown on the laptop version.

## 8. Attack and defence summary

| Attack | Tests | Blocked |
|---|---|---|
| Password guessing | 8 | 8 |
| SQL injection | 9 | 9 |
| XSS | 5 | 5 |
| Broken access control | 15 | 15 |
| Online shop | 12 | 12 |
| Total | 49 | 49 |

In the demo we also run the insider attack: a stolen admin password is used to set all Islamabad stock to 0. We then find the attack in the Audit Logs, deactivate the account, verify the last backup and restore it. The stock comes back, the attack rows stay in the log, and the attacker's account stays blocked.

## 9. Screenshots

1. Login page
2. Dashboard
3. Products
4. Sales
5. Stock Transfers
6. Procurement
7. Users
8. Branches
9. Audit Logs
10. Backups
11. Attack tool output
12. Audit Logs after the attack
13. Shop, Cart and My Orders (customer)
14. Online Orders and Payments (staff)
15. Reports
16. Security Center
17. Notifications

## 10. Conclusion

In this project we turned a simple one-store e-commerce website into a multi-branch enterprise system. We learned how one shared database can keep each branch's data separate, why every security check must happen on the server and not only in the browser, and how audit logs and backups help a company find out what happened after an attack and recover from it.

Future work: two-factor login for admins, an AI assistant for stock questions, a mobile app, and integration with Odoo.

## Appendix: test logins

See `README.md`. All test passwords are `Demo@Shield2026`. All data is dummy data.
