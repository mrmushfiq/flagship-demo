# Cloud (AWS or Azure): everything in internal.md, plus

- **CL-01** Accidental exposure: no public storage bucket, security group or network rule open to the internet (0.0.0.0/0), public snapshot, or load balancer created internet-facing. The review reads every infrastructure-as-code change for these; the gate flags the common patterns.
- **CL-02** Least privilege: narrow roles, no wildcard permissions, no long-lived access keys.
- **CL-03** Secrets: in AWS Secrets Manager or Azure Key Vault, never in code, environment files or images.
- **CL-04** Business associate agreement coverage: patient data only in the provider's HIPAA-eligible services; any service outside that list, including an AI or model API without a BAA, is a violation.
- **CL-05** Encryption with managed keys for databases, buckets, backups and snapshots.
- **CL-06** Cloud audit logs (CloudTrail, Azure Activity Log) on, protected from deletion, and kept.
- **CL-07** No changes made in the console that bypass infrastructure-as-code review.
- **CL-08** The instance metadata service can't be reached through server-side request forgery (IMDSv2 on AWS).
