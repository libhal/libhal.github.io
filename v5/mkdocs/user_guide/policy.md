# ⚖️ Policies & FAQ

## 🧪 How are the drivers tested?

Every driver is reviewed by a maintainer before it's added to libhal, and its
code is checked by automated tools.

The most important test is running the driver on real hardware. If a driver
hasn't been tested on hardware yet, its documentation contains a warning, and an
issue in its repository tracks the missing test.

The documentation of each interface specifies the behavior of its functions,
including their errors. Every driver has to follow this specification, so your
application works the same way with each of them.

If a driver behaves differently, this is a bug. Please report it as an issue in
the repository of the library.

## 🔁 Can I use different major versions of libhal together?

**libhal 4 and libhal 5: no.** The names of libhal 4's classes don't contain a
version, so the compiler can't distinguish its `hal::i2c` from the one in libhal
5. An application can only use one of them. The [home
page](../index.md#library-versions) lists which library versions work together.

**libhal 5 and later versions: this is the plan.** The interfaces of different
major versions will never be directly compatible. For example, a driver for
libhal 5 won't accept an I2C bus from libhal 6. An adapter can connect them: a
small class that implements the `hal::i2c` interface of libhal 5, and passes
each transaction to a bus from libhal 6.

For this, an application has to contain the drivers of both versions. That's why
the full name of every class in libhal 5 [contains its major
version](../contributor_guide/style.md#s46-versioned-inline-namespaces):
`hal::i2c` is short for `hal::v5::i2c`. There's no libhal 6 yet, so you can't
use this today.

## 🏭 Does libhal use code from chip vendors?

No. We want to write each driver once, and use it on as many chips as possible.
Some vendors make chips that are compatible with another vendor's chips, so the
same driver can support all of them.

The libraries of chip vendors (SDKs) can prevent this, because parts of them may
only be used with the vendor's own chips. Two examples are [ST's USB
library](https://github.com/STMicroelectronics/stm32-mw-usb-device/blob/master/LICENSE.md)
for STM32 chips and [Nordic's nRF Connect
SDK](https://github.com/nrfconnect/sdk-nrf/blob/main/LICENSE). With libhal, you
can switch to a compatible chip without checking the license of each driver.

libhal's drivers are written from the information in public datasheets and
reference manuals. Other code is only used if its license allows its use with
every chip, such as Apache 2.0.

## 📄 Does libhal support devices without public documentation?

No, for two reasons:

1. The driver could publish confidential information of the manufacturer.
2. Other contributors couldn't maintain the driver without the documentation of
   the device.

You can still write a driver for the device in your own library, and use it with
all of libhal's interfaces.

## 💼 Can I use libhal in a product?

Yes. libhal has the [Apache 2.0
license](https://github.com/libhal/libhal/blob/main/LICENSE), which allows
commercial use. You don't have to publish your own code. The license contains
the exact requirements, such as the notice that your product has to include.

## 🛟 Is libhal safe enough for medical devices or cars?

libhal doesn't have a safety certification, which these products require. A
certification is one of our [long-term
goals](../contributor_guide/philosophy.md#d3-safe-reliable).

## 🙋 What can I do if my device isn't supported?

- **Write a driver.** [Writing a
  Driver](../contributor_guide/writing_a_driver.md) explains the process step by
  step, and the maintainers help you during the review.
- **Request a driver.** Open an issue in the library that the device belongs to,
  and include a link to its datasheet.
