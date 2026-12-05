# Defender Report: RetailShield AI

> **Draft.** Fill in the parts marked **[ ]** and add your own screenshots.

| | |
|---|---|
| Group | **[Group No.]**, **[member names]** |
| System defended | RetailShield AI (Django REST API + React website) |
| Date | **[date]** |

## 1. Security layers in our system

| Layer | What it does | Where in the code |
|---|---|---|
| Hashed passwords | PBKDF2-SHA256 with salt. Passwords are never stored as plain text. | Django `create_user()` and `set_password()` |
| Strong password rules | Minimum length, not common, not only numbers | `AUTH_PASSWORD_VALIDATORS` in `settings.py` |
| Login lockout | 5 wrong passwords in 15 minutes locks the account (429) | `login()` in `views.py` |
| Rate limit | Max 20 login requests per minute from one IP; 10 password-reset emails per hour | `LoginRateThrottle`, `DEFAULT_THROTTLE_RATES` |
| SQL injection protection | Django ORM sends user text as **parameters**, never as SQL code | `Product.objects.filter(name__icontains=search)` |
| XSS protection | `<` and `>` refused in names and notes; React escapes output; CSP header `script-src 'self'` | `validators.py` (`no_html`), `SECURE_CSP` |
| Server-side role checks | Every request checks the role and branch on the server (hidden buttons are only for looks) | `permissions.py`, `get_queryset()` in every view |
| Branch isolation | Branch users only see their own branch; other ids return 404 | `get_queryset()` filters `branch_id` |
| Trusted prices | Sales and online orders take the price from the product on the server; the browser only sends ids and quantities | `sales_views.py`, `shop_views.py` (checkout) |
| Customers kept apart from staff | Customers can't become staff: sign-up always sets the role "customer". The `StaffOnly` permission refuses a customer token on every staff API (403). | `customer_views.py`, `permissions.py` |
| Own data only (customers) | Carts, addresses and orders are filtered by the logged-in customer; other ids give 404 | `shop_views.py` |
| Safe checkout | One database transaction with the product rows locked, stock checked again, and a refund can't be more than was paid | `shop_views.py`, `orders_views.py` |
| Safe photo upload | Only JPG, PNG and WEBP (the file's first bytes are checked), a 2 MB limit, and a random file name | `images.py` |
| Monitoring and alerts | Security Center: failed logins, locked accounts, suspicious IPs, self-check tests, incident records. Notifications alert the Super Admin about locked accounts and denied actions. | `security_views.py`, `notify.py` |
| Token login | Token deleted on logout, password change and restore | `logout()`, `change_password()`, `backup.py` |
| Locked audit log | Every login, change, backup, restore and sale is logged with time, user, branch and IP. SQLite triggers block UPDATE and DELETE. | `audit.py`, `apps.py` (triggers) |
| Backups | Backup Now, a daily automatic backup in a separate folder, SHA-256 check before restore, and a safety copy before restore | `backup.py`, `daily_backup.bat` |

## 2. Detection: how each attack shows up in the Audit Logs

| Attack | What the admin sees (Audit Logs page) |
|---|---|
| 1. Password guessing | `LOGIN_FAILED` "Wrong password (1/5)" ... "(5/5)", then `LOGIN_BLOCKED`, all with the attacker's **IP**. The Dashboard "Failed logins (24h)" card goes up. |
| 2. SQL injection | Login tries show as `LOGIN_FAILED` "Unknown username" with the strange username text, e.g. `' OR '1'='1' --`. |
| 3. XSS | Nothing is saved, so no product row exists with script code. |
| 4. Access control | `SALE_DENIED` for selling another branch's product; `BACKUP_DENIED` for backup pages. |
| 5. Insider damage | Many `PRODUCT_UPDATE` rows in a few seconds by one user: "price 1.00, stock 0", with time, branch and IP. |

**Tip for the demo:** use the "Failures only" filter, and search for an IP or a username.

## 3. Response and recovery (attack 5, "attack then restore")

1. **Detect.** Audit Logs, search `PRODUCT_UPDATE`. Note the user (`islamabad_admin`), the time and the IP (screenshot `2_logs_attack.png`).
2. **Contain.** Users, **Deactivate** `islamabad_admin`. This deletes the attacker's token immediately (`USER_DEACTIVATE` in the log).
3. **Verify the backup.** Backups, **Verify** the last backup made before the attack. The SHA-256 must match (`BACKUP_VERIFY ... OK`).
4. **Restore.** Type the file name to confirm. The system first saves a "prerestore" safety copy (`RESTORE_COMPLETED`).
5. **Check.**
   * Products: the Islamabad stock and prices are back (`6_after_restore_products.png`).
   * Audit Logs: the attack rows are **still there**, because the logs are copied forward on restore (`7_after_restore_logs.png`).
   * Users: `islamabad_admin` is **still deactivated** (`8_after_restore_users.png`).
6. **Afterwards.** Reset the user's password (Users, Reset password) before switching the account on again.

## 4. Weakness found and fixed

* **Problem:** restoring a backup also restored the old user table. A deactivated attacker became active again, with the old password, and the old token worked again.
* **Fix (`backup.py`, step 4 of `restore_backup`):** after copying the backup in, we copy every user's **current** `password` and `is_active` back from the safety copy, and delete all login tokens.
* **Proof:** after the restore, the attacker's token gets 401 and the attacker's login gets 400.

## 5. What we would add next (recommendations)

* HTTPS (TLS) when the system is deployed, so tokens can't be read on the network.
* Two-factor login (OTP) for Super Admin and Branch Admins.
* An alert email to the Super Admin when an account is locked, or when many changes happen in a short time.
* Store the token in an HttpOnly cookie instead of localStorage.
* PostgreSQL with a separate read-only database user for reports, and encrypted off-site backups.

## 6. Conclusion

All 49 automated attacks were blocked by server-side controls. The insider attack with a stolen password was detected in the audit log, contained by deactivating the account, and fully recovered from a verified backup, with the evidence kept.
