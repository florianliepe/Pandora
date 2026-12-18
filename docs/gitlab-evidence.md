# Read-only GitLab Evidence

Pandora stays on GitHub. Its existing GitHub worker, merge checks, deployment observations, and ticket/test state are unchanged. GitLab evidence is stored separately on a prepared manual Me.IDs handoff.

1. Prepare a Me.IDs fix handoff in Pandora. Link the private GitLab MR by its project-local IID and add the exact opaque `Pandora-Delivery: <handoff-id>` line to the MR description. Do not copy ticket text or screenshots.
2. The optional GitLab stage of the existing collector reads the MR and its associated pipelines using GET requests only. It accepts only GitLab.com project ID `90382411`, same-project MRs targeting `main`, and the newest observed MR-head pipeline for the exact candidate SHA. Branch pipelines and merged-results pipelines do not qualify. Only normalized evidence is saved; redirect following and execution data retention are disabled.
3. The next valid poll displays the MR and pipeline on the handoff. An authorization failure, missing marker, stale observation, changed evidence, or relink does not authorize anything. A green GitLab pipeline does not close tickets, record functional tests, merge code, or attest to deployment.

## Enable Later

Provide a dedicated project-scoped GitLab credential with read-only API access in the n8n credential store. Configure an HTTP Header Auth credential, then pass only its credential ID as `PANDORA_GITLAB_READ_CREDENTIAL_ID` while generating the collector. Without this setting, the generator makes no GitLab calls. For dry-run generation use `PANDORA_PIPELINE_STORE_ID` and `PANDORA_PIPELINE_WORKFLOW_OUTPUT` to point to a fixture store ID and local output file. Do not use the Git Credential Manager token for the collector.

Release the updated Pandora store/runtime and generated collector only through the usual Pandora deployment approvals. The local verification did not activate or modify n8n or publish Pandora. The existing GitHub store and workflows remain the source of truth.

## Isolated credential rehearsal (18 December)

GitLab Free does not issue native project access tokens. The project-only service account with temporary Reporter membership provides an alternative once a token with only `read_api` is created. Do not assign group access or use a token from a human Owner account.

The local `scripts/rehearse-gitlab-collector.ps1` uses a hidden terminal prompt and encrypts the credential with Windows DPAPI under the current user, outside the repository. It does not configure production n8n. The Node runner verifies the scope through GitLab's token self endpoint, executes the generated collector's planning and callback code against the isolated synthetic store, and makes only fixed GitLab GET requests. It also supports explicit connector replay for test evidence without claiming token authentication.

On 18 December, `scripts/store-gitlab-token-local.mjs` securely verified the expected service account identity and exact read_api scope before encrypting the copied token in the isolated DPAPI store. The one-time loopback bridge shut down after storage. Running the PowerShell rehearsal against synthetic MR !3 and its actual GitLab pipeline 3217727668 returned `transport=read-only-service-token, status=passed, ticketStatus=reported, functionalRuns=0`. The real n8n-hosted collector remains unactivated; no production credential was changed.
