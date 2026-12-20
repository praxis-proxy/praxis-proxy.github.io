# Contributing

Thank you for your interest in contributing! Start by
reading the [development conventions]. Submissions that
do not follow the conventions will be rejected.

[development conventions]:
https://github.com/praxis-proxy/conventions/blob/main/docs/conventions.md

## Getting Started

For changes to imported product documentation, submit the edit in the
[owning repository] first. For website changes, install the
[website requirements], fork this repository and clone your fork.

1. Run `make init` to initialize the source submodules and site dependencies.
2. Run `make serve` and preview your changes at <http://localhost:1313/>.
   Stop the preview with Ctrl+C before building or checking the site.
3. Run `make check` to build the site and check the documentation adapter,
   presentation, internal links and fragments.

[owning repository]: README.md#source-revisions-and-releases
[website requirements]: README.md#requirements

## Picking Up an Issue

Start with an [unassigned website issue]. Check the discussion and linked
pull requests for work in progress, then verify the issue's triage and
priority.

- Under the [shared triage criteria], a maintainer must give the issue a
  milestone and add it to a project board.
- In this repository, you can take issues with a Priority of `Medium` or
  `Low`. Maintainers assign `Urgent` and `High` work.

The website's [triage workflow] updates labels when milestones change.
`triage/accepted` alone doesn't tell you whether an issue is available.
[Prow] handles `/assign` and `/unassign` comments separately. If you can't
confirm eligibility or assign yourself, ask a maintainer on the issue.

[unassigned website issue]:
https://github.com/praxis-proxy/praxis-proxy.github.io/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee
[shared triage criteria]:
https://github.com/praxis-proxy/conventions/blob/main/docs/development.md#picking-up-work
[triage workflow]: .github/workflows/issue-triage.yaml
[Prow]: .github/workflows/prow.yml

## Larger Changes

Features that span multiple PRs, introduce new
architectural patterns, or affect the public interface
go through the [proposal process].

[proposal process]: https://github.com/praxis-proxy/enhancements/blob/main/docs/process.md

## Pull Request Guidelines

Follow the shared [PR conventions] when preparing a pull request.

- A maximum added lines count of production code (tests, docs, examples excluded)
- A `Signed-off-by` trailer on every commit (`git commit -s`)
- Cryptographically signed commits (GPG or SSH)
- Human authorship: commits authored or signed-off by tools are rejected
- Conventional commit subjects (`type(scope): summary`, ≤72 chars)

[PR conventions]:
https://github.com/praxis-proxy/conventions/blob/main/docs/conventions.md#pull-request-conventions
