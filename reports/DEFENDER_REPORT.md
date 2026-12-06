# Defender Report: RetailShield AI

| | |
|---|---|
| Group | [Group No.], Aatka Mustafa (1079), Sumaira Bibi (1063), Aleeza Muqadas (1013), BSIT/FOC/F23/A |
| System defended | RetailShield AI (Django REST API and React website) |
| Date | 6 December 2026 |

## 1. Security layers

| Layer | What it does | Where in the code |
|---|---|---|
| Hashed passwords | Passwords are stored as PBKDF2-SHA256 hashes with a salt, never as plain text | Django `create_user()`, `set_password()` |
| Password rules | Minimum length, not a common password, not only numbers | `AUTH_PASSWORD_VALIDATORS` in `settings.py` |
| Login lockout | 5 wrong passwords in 15 minutes locks the account | `login()` in `views.py` |
| Rate limit | At most 20 login requests per minute from one IP address | `LoginRateThrottle` in `views.py` |
| SQL injection protection | The Django ORM sends user input as data, never as SQL code | every `objects.filter(...)` |
| XSS protection | `<` and `>` refused in names and notes, React escapes output, Content-Security-Policy header | `validators.py`, `SECURE_CSP` |
| Server-side role checks | Every request checks role and branch on the server | `permissions.py`, `get_queryset()` |
| Branch isolation | Branch users only get their own branch's records. Other IDs return 404 | `get_queryset()` |
| Trusted prices | The server takes the price from the product. The browser only sends IDs and quantities | `sales_views.py`, `shop_views.py` |
| Customers kept apart | Sign-up always gives the role "customer", and customer tokens are refused on staff APIs | `customer_views.py`, `permissions.py` |
| Safe photo upload | Only JPG, PNG and WEBP (checked from the file's first bytes), 2 MB limit, random file name | `images.py` |
| Token handling | The token is deleted on logout, password change, deactivation and restore | `views.py`, `account_views.py`, `backup.py` |
| Locked audit log | Every login, change, sale, backup and restore is saved with time, user, branch and IP. Database triggers block UPDATE and DELETE | `audit.py`, `apps.py`, migration `0010` |
| Backups | Backup Now, daily automatic backup, SHA-256 check, and a safety copy before every restore | `backup.py`, `daily_backup.bat` |
| Monitoring | Security Center shows failed logins, locked accounts and suspicious IPs, runs a self-check, and keeps incident records | `security_views.py`, `notify.py` |
| HTTPS (live version) | The website on Vercel only runs over HTTPS, with secure cookies and HSTS | `settings.py` |

## 2. How each attack shows up in the Audit Logs

| Attack | What the Super Admin sees |
|---|---|
| 1. Password guessing | `LOGIN_FAILED` "Wrong password (1/5)" up to "(5/5)", then `LOGIN_BLOCKED`, all with the attacker's IP address |
| 2. SQL injection | `LOGIN_FAILED` "Unknown username" with the strange text, for example `' OR '1'='1' --` |
| 3. XSS | Nothing is saved, so no product contains script code |
| 4. Access control | `SALE_DENIED`, `BACKUP_DENIED` and similar rows with the user and IP |
| 5. Insider attack | Many `PRODUCT_UPDATE` rows by one user within a few seconds, "price 1.00, stock 0", with time, branch and IP |

The "Failures only" filter and the search box make these rows easy to find.

## 3. Response to the insider attack (attack then restore)

1. Detect: open Audit Logs and search `PRODUCT_UPDATE`. Note the user (`islamabad_admin`), the time and the IP address.
2. Contain: open Users and deactivate `islamabad_admin`. This logs the attacker out at once.
3. Check the backup: open Backups and press Verify on the last backup made before the attack. The SHA-256 must match.
4. Restore: confirm the restore. The system first saves a safety copy of the current database.
5. Check the result:
   - Products: Islamabad stock and prices are back.
   - Audit Logs: the attack rows are still there, because logs are carried forward on restore.
   - Users: `islamabad_admin` is still deactivated.
6. Afterwards: reset that user's password before turning the account back on.

## 4. Weakness found and fixed

- Problem: restoring a backup also restored the old user table. A deactivated attacker became active again with the old password, and the old token worked again.
- Fix: after a restore, every user's current password and active status are copied back from the safety copy, and all login tokens are deleted.
- Proof: after the restore, the attacker's token is rejected (401) and the attacker's login fails (400).

## 5. Known limits and future work

- A stolen password still works, because there is no two-factor login yet. We rely on the audit log and backups to detect and recover. Future work: one-time codes (OTP) for admins.
- Anyone who knows a username can lock that account for 15 minutes by entering wrong passwords on purpose. Future work: a CAPTCHA after a few failed attempts.
- The login token is kept in the browser's local storage. Future work: move it to an HttpOnly cookie and give it an expiry time.
- Future work: email the Super Admin when an account is locked or when many changes happen in a short time.

## 6. Conclusion

All 49 automated attacks were blocked by checks on the server. The insider attack with a stolen password was detected in the audit log, stopped by deactivating the account, and fully recovered from a verified backup, with the evidence kept.
