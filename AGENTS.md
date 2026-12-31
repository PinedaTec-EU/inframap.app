# Contributing to Infra Map

This repository is public. Review every staged file and its history before pushing. Use invented data for examples, tests, screenshots and logs. Keep installation inventories, addresses, local configuration, operator runbooks, cluster resources, credentials and database files outside this repository. Do not copy deployment data into issues, pull requests, CI outputs or container layers.

The server and root Action share the version 1 document schema. Preserve stable instance IDs and keep publication distinct from deployment confirmation. Update the integration test and compatibility notes when a contract changes.

Run `npm ci --ignore-scripts`, `npm test`, `npm run build` and `npm run test:browser` before submitting changes. Run upstream checks only for maintainer pushes to branches in this repository. Require self-hosted Linux runners, pinned actions and read-only checks. Never execute fork or pull request code on these runners or pass issue content into jobs. Keep the upstream repository and maintainer ID guards on both workflows, including reruns. Reserve package publication for a manual maintainer dispatch on the reviewed main branch.
