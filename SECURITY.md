# Security

Report vulnerabilities privately through the repository’s Security tab when private reporting is available. If unavailable, open an issue asking for a private channel without disclosing any technical details. Never include a real token, private key, account details, personal information or customer records in an issue.

The server alone holds provider credentials and the Supabase backend key. Only the Supabase URL, publishable key and optional Apple Services ID belong in the client. Keep billing disabled until signature checks, payment state, refund handling, portal access and account isolation have been tested in a sandbox. Rotate exposed credentials at the issuing service immediately.
