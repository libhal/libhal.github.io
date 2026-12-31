# 🤖 AI Policy

You can use AI tools, such as large language models (LLMs), to contribute to
libhal. **You're responsible for everything that you submit, however it was
written.** This includes code, documentation, commit messages, pull requests,
issues and comments.

There are two reasons for these rules:

- **Nobody should be the first person to read someone else's generated code.**
  Whoever generated it reads it first. Otherwise, the reviewers have to do the
  work of the author.
- **libhal controls hardware.** A bug can damage equipment or hurt someone, so
  people have to understand the code that we add.

The rules are based on the [policy of the Go
project](https://go.dev/blog/llm-era).

## ✅ Before you submit

1. **Review it yourself.** Read everything that you submit, including the
   description of the pull request.
2. **Understand it.** You have to be able to explain every line that you
   changed, and to discuss the details of an issue that you opened. Unit tests
   are an exception, because we
   [prefer generated ones](writing_a_driver.md#test-it). That page explains
   which of them you have to read.
3. **Follow our rules.** The [Style Guide](style.md) and the [Driver
   Guidelines](driver_guidelines.md) also apply to generated code.
4. **Say what you tested on hardware**, and on which device. If you didn't test
   it on hardware, say that.
5. **Explain why a bug matters.** State whether it affects a real project, or
   could only happen in theory.
6. **Start a pull request with a short summary.** An AI tool can write it, but
   check that it's correct.
7. **Mark unfinished work.** You can share a draft or ask a question about code
   that you haven't reviewed yet, if you say so. For example, open a draft pull
   request and write "LLM draft, not reviewed yet" at the top.
8. **Don't list an AI tool as a co-author.** Only a person can be responsible
   for a contribution.

You don't have to say that you used AI. If you like, name the models that you
used in the description of the pull request. This helps us learn which models
work well for which tasks.

## 🚫 If a contribution doesn't follow the rules

Maintainers can close it without a review. Someone who repeatedly ignores the
rules can be banned from contributing.

## 💡 Where AI tools help

We recommend an LLM for some tasks:

- [Writing unit tests](writing_a_driver.md#test-it) for a driver
- [Updating the docs](writing_a_driver.md#share-it) after an API has changed
- [Comparing many devices](interface_guidelines.md#do-you-need-a-new-one) for a
  new interface
