# Security Specification — AL-MAKAH MOTORS

## 1. Data Invariants
1. **Verified Auth Gate**: Every read and write requires Firebase Authentication with `request.auth.token.email_verified == true` and an active Owner or Staff account. Pending/unapproved users can only read/create their own `users/{uid}` document with `role == 'pending'` and `active == false`.
2. **No Self-Privilege Escalation**: Non-owner users cannot set or mutate `role`, `active`, or `permissions` on any `users/{uid}` document. Only the Owner (`ammarakram1937@gmail.com` or existing `role == 'owner'`) can assign `staff` roles and permissions.
3. **Immutable Financial Ledger**: `payments`, `vehicle_returns`, and `audit_logs` are strictly append-only (`allow update, delete: if false`). `bookings` and `expenses` forbid deletion (`allow delete: if false`).
4. **Relational Integrity**:
   - Every booking must reference an existing or batch-created `vehicleId` and `customerId` (`existsAfter`).
   - Every payment must reference an existing or batch-created `bookingId` and `customerId` (`existsAfter`) and have `amount > 0`.
   - Every vehicle return must reference an existing `bookingId` and `vehicleId`.
5. **No Payment Method Bypass**: `paymentMethod` is strictly constrained to `['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer']`.
6. **Temporal Integrity & Immortality**: `createdAt` and `updatedAt` must equal `request.time`. `createdBy` must match `request.auth.uid` on create and remain immutable on update.
7. **PII Isolation**: Customer CNIC, phone, address, and financial balances are only readable by verified active Staff or Owner accounts.

## 2. Dirty Dozen Adversarial Payloads
1. **Privilege Escalation**: User creates `/users/{uid}` with `{ role: 'owner', active: true }` -> `PERMISSION_DENIED`.
2. **Ghost Field Injection (Shadow Update)**: Staff creates a vehicle with `{ ..., isAdminOverride: true }` -> `PERMISSION_DENIED` (`hasOnly` rejects).
3. **Unverified Email Spoofing**: Request with `email == 'ammarakram1937@gmail.com'` and `email_verified == false` -> `PERMISSION_DENIED`.
4. **Card Payment Injection**: Booking created with `paymentMethod: 'Credit Card'` -> `PERMISSION_DENIED`.
5. **Orphaned Payment**: Payment created with non-existent `bookingId: 'fake_id'` -> `PERMISSION_DENIED` (`existsAfter` fails).
6. **Negative Payment / Zero Amount**: Payment created with `amount: -5000` -> `PERMISSION_DENIED`.
7. **Historical Payment Overwrite**: Staff attempts `update` or `delete` on `/payments/{paymentId}` -> `PERMISSION_DENIED`.
8. **Historical Booking Deletion**: Owner or Staff attempts `delete` on `/bookings/{bookingId}` -> `PERMISSION_DENIED`.
9. **Terminal Booking Tampering**: Non-owner staff attempts to modify a booking whose `status == 'Returned'` -> `PERMISSION_DENIED`.
10. **ID Poisoning**: Creating document with 500-char ID or invalid characters `../admin` -> `PERMISSION_DENIED` (`isValidId`).
11. **Backdated Timestamp Spoofing**: Creating payment with client-supplied `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
12. **Unauthorized PII Read**: Pending or unapproved user attempts `list` on `/customers` -> `PERMISSION_DENIED`.
