# ⚖️ Policies & FAQ

## 🧪 How do I know that a driver works?

Every libhal driver is reviewed by a person before it's added, and its code is
checked automatically.

The most important test is running it on real hardware. If nobody has done that
yet, the driver's documentation has a warning. We keep a list of those as
issues, so that we don't forget them.

An interface's documentation says exactly what each function does, and when it
fails. All of its drivers have to follow that, so your application works the
same way with each of them.

If a driver does something else, that's a bug. Please open an issue in the
library's repository.

## 🔁 Can I use libhal 4 and libhal 5 together?

No. Use one of them for your whole application, because their drivers don't fit
together. libhal 5 is still in alpha, so its API can still change. The
[home page](../index.md#library-versions) lists which versions work together.

## 🏭 Do you use the vendors' code?

No. Chip vendors often have their own libraries (SDKs), but many of their
licenses only allow you to use them with that vendor's chips. That doesn't fit
an open source library that works everywhere.

So we write our drivers ourselves, with the information in the public datasheets
and manuals. We only use other code if its license allows it, such as Apache
2.0.

## 📄 What if a device has no public manual?

Then it won't get a driver in libhal. There are two reasons:

1. We could publish something that the company wants to keep secret.
2. If nobody can read how the device works, nobody can fix the driver.

You can still write one for yourself, in your own library. It works with all of
libhal's interfaces.

## 💼 Can I use libhal in a product?

Yes. libhal has the [Apache 2.0
license](https://github.com/libhal/libhal/blob/main/LICENSE), which allows you
to sell what you make with it. You don't have to publish your own code. Read the
license for the details, such as the notice that you have to include.

## 🛟 Is libhal safe enough for medical devices or cars?

Not by itself. Products like these need an official safety certification, and
libhal doesn't have one. It's one of our
[long-term goals](../contributor_guide/philosophy.md#d3-safe-reliable).

## 🙋 My device isn't supported. What can I do?

- **Write a driver.** [Writing a
  Driver](../contributor_guide/writing_a_driver.md) shows how, step by step, and
  we help you with the review.
- **Ask for it.** Open an issue in the library that it belongs to. Include a
  link to its datasheet.
