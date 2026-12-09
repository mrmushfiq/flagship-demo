# Public, patient-facing: everything in internal.md and cloud.md, plus

- **PB-01** Object-level authorization: every endpoint that returns patient data checks the record belongs to the caller. A patient changing an ID must never see another record. The top risk for healthcare APIs.
- **PB-02** Accounts: rate limits and protection against credential stuffing, no account enumeration through sign-up or reset messages, strong account recovery, identity proofing at sign-up.
- **PB-03** Proxy access: who may see which records for parents, caregivers and adolescents, including confidential care for minors.
- **PB-04** Tracking: no analytics or advertising scripts on signed-in pages that can send patient data to third parties (HHS guidance from 2022, revised 2024, was partly struck down for public pages; signed-in pages remain a clear risk).
- **PB-05** Over-sharing APIs: responses carry only the fields the screen needs.
- **PB-06** Notifications: no patient details in email subjects, text messages or lock-screen previews.
- **PB-07** Uploads: file type and size checks, and malware scanning for documents and images patients upload.
- **PB-08** Before launch: an outside penetration test, bot and abuse protection, and an incident response plan that meets the breach notification rule.
