# Security and privacy

This application is designed for one user on one computer. The Python server binds to `127.0.0.1` and is not an authenticated multi-user service. Do not expose it to a network or deploy it as-is to a public server.

The local `data/` directory may contain manuscript metadata, reviewer comments, file paths, uploaded documents, and personal settings. It is excluded from Git by default. Keep backups private and do not attach them to public issues.

To report a security issue, contact the repository maintainer privately. Do not include real records, reviewer correspondence, full paths, API keys, or unpublished manuscript content in public reports.
