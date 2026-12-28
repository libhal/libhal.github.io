# ⚖️ Policies & FAQ

## 🧪 How are the drivers tested?

**The most important test for a driver is to run it on real hardware.** If a
driver hasn't been tested that way yet, its documentation has a warning, and an
issue in its repository tracks the missing test. A maintainer also reviews every
driver before it's added to libhal, and automated tools check its code.

**Every driver has to follow the documentation of the interface that it
implements**, including the errors that each function can report. This is what
lets you replace one driver with another without changing the rest of your
application. If a driver doesn't behave as documented, that's a bug, and you can
report it as an issue in the repository of its library.

## 🔁 Can I use different major versions of libhal together?

**You can't use libhal 4 and libhal 5 in the same application.** Many of their
classes have the same names, such as `hal::i2c`, `hal::input_pin` and
`hal::output_pin`, and the compiler can't tell the two versions apart. The [home
page](../index.md#library-versions) lists which library versions work together.

**We want this to work for libhal 5 and every version after it.** The full name
of each class in libhal 5 [contains its major
version](../contributor_guide/style.md#s46-versioned-inline-namespaces). For
example, `hal::i2c` is short for `hal::v5::i2c`. This allows an application to
contain the classes of both libhal 5 and libhal 6.

**The interfaces of the two versions still won't be compatible.** For example,
you can't pass a libhal 6 I2C bus to a driver that was written for libhal 5. To
connect them, you need an adapter, which is a small class that implements the
libhal 5 interface and passes each call to the libhal 6 object. libhal 6 doesn't
exist yet, so you can't do this today.

## 🏭 Does libhal use code from chip vendors?

**Sometimes. It depends on the license of the code.** For example,
[libhal-picosdk](https://github.com/libhal/libhal-picosdk) is built on the [Pico
SDK](https://github.com/raspberrypi/pico-sdk) from Raspberry Pi. Its license is
[BSD-3-Clause](https://github.com/raspberrypi/pico-sdk/blob/master/LICENSE.TXT),
which allows its use with every chip. libhal-picosdk only supports libhal 4 for
now.

**We don't use vendor code that may only run on the vendor's own chips.** [ST's
USB
library](https://github.com/STMicroelectronics/stm32-mw-usb-device/blob/master/LICENSE.md)
and [Nordic's nRF Connect
SDK](https://github.com/nrfconnect/sdk-nrf/blob/main/LICENSE) both have a
license like this. We want to write a driver once and use it on as many chips as
possible. Some vendors make chips that are compatible with another vendor's
chips, and the same driver should work on all of them.

That's why we write many of our drivers ourselves, from public datasheets and
reference manuals. The drivers in
[libhal-arm-mcu](https://github.com/libhal/libhal-arm-mcu) are an example of
this. You can use them on a compatible chip without checking the license of each
driver.

## 📄 Can I distribute my own private drivers?

**Yes, and we encourage it.** Anyone can make a library with drivers that use
libhal's interfaces, and share it or sell it. You don't have to publish the
source code, so a company can also distribute its drivers as a compiled library.

The libhal organization doesn't manage these libraries, so contact their authors
if you need help with one. **The organization only publishes drivers for devices
that have a public datasheet**, for two reasons:

- A driver could reveal confidential information from the manufacturer.
- Other contributors couldn't maintain the driver, because they don't have the
  documentation that it's based on.

## 💼 Can I use libhal in a product?

**Yes. You can sell products that use libhal, and you don't have to publish your
own code.** libhal has the [Apache 2.0
license](https://github.com/libhal/libhal/blob/main/LICENSE), which allows
commercial use. 

**You have to include a copy of the license with your product**, for example in
its manual or on a screen that lists the licenses. If a library has a `NOTICE`
file, which credits the people who wrote it, include the text of that file too.

## 🛟 Is libhal safe enough for medical devices or cars?

**Not on its own.** Medical devices and cars have to meet safety standards, and
libhal isn't certified for any of them. We want libhal to be ready for
certification in the [long
term](../contributor_guide/philosophy.md#d3-safe-reliable).

## 🙋 What can I do if my device isn't supported?

- **Write a driver.** [Writing a
  Driver](../contributor_guide/writing_a_driver.md) explains each step, and the
  maintainers help you during the review.
- **Request a driver.** Open an issue in the repository of the library that the
  device belongs to, such as
  [libhal-sensor](https://github.com/libhal/libhal-sensor) for a sensor, and
  include a link to the device's datasheet.
