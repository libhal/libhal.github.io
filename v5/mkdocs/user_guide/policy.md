# ⚖️ Policies & FAQ

## 🧪 How is libhal tested?

**Every change is checked automatically before it's added to libhal.** How we
test the code depends on what it does:

- **Code that doesn't need hardware always has unit tests**, which are small
  programs that check the code on a computer.
  [scatter_span](https://github.com/libhal/scatter_span) and most of
  [libhal-util](https://github.com/libhal/libhal-util) are tested this way.
- **Device drivers** control something outside the microcontroller, such as a
  sensor or a motor. They have unit tests that replace each interface that the
  driver uses with a mock (also called a fake or a stub). This is simple code
  that takes the place of the real thing. For example, the mock of an I2C bus
  records every message that a sensor driver sends, and answers with example
  data from the datasheet.
- **Peripheral drivers** control the hardware inside the microcontroller, such
  as its I2C or ADC peripherals. They use registers instead of interfaces, so
  their unit tests replace the registers with ordinary memory, and check the
  values that the driver writes to it. Some hardware works in the background
  while the processor does something else, such as DMA. To test a driver for it,
  the test should start a thread that acts as the hardware and changes the
  registers while the driver waits. Some of these drivers don't have tests yet,
  and an issue in their repository tracks each one.
- **Code that needs a specific processor** runs in an emulator, which is a
  program that imitates that processor. For example, we test
  [libexcept](https://github.com/libhal/libexcept), our C++ exception runtime
  for Arm Cortex-M processors, in [QEMU](https://www.qemu.org).
- **Our [LLVM toolchain](https://github.com/libhal/llvm-toolchain)** is tested
  by compiling small applications with it on Linux, macOS and Windows. Some of
  them are also compiled for Arm Cortex-M processors.

**Every device driver has to use interfaces, such as `hal::i2c`,
and never a concrete class, such as `hal::stm32f1::i2c`.** This policy makes the
driver [work on any
platform](../contributor_guide/driver_guidelines.md#works-with-any-platform),
and it's also what makes the driver testable, because a test can replace an
interface with a mock.

**We prefer to use large language models (LLMs) to write the unit tests for
drivers.** Writing them by hand can take most of a day, or up to a week, and
it's easy to make a wrong assumption about how the device behaves. An LLM can
write these tests quickly from the datasheet and the driver's code, and they're
usually accurate. A maintainer still reviews them.

**Reading the tests also shows us whether an API is easy to use.** For example,
the tests of scatter_span needed too much code to pass a single object to a
function. We fixed this in
[scatter_span#29](https://github.com/libhal/scatter_span/pull/29), which lets
you pass the object directly.

**Drivers also have to be tested on real hardware**, because a unit test can't
prove that a driver works with the real device:

- **Peripheral drivers** are tested with the
  [HALbORD](https://oshwlab.com/libhal/halbord), our carrier board for MicroMod
  processor boards. It has a built-in debugger and a logic analyzer, which
  records the signals on the pins. This allows a script to load a test onto the
  microcontroller, run it and check the signals.
- **Device drivers** are tested with the device connected to a
  microcontroller. Each device needs its own setup, so a person has to do this.
  If a driver hasn't been tested this way yet, its documentation has a warning,
  and an issue in its repository tracks the missing test.

**Every driver has to follow the documentation of the interface that it
implements**, including the errors that each function can report. This is what
lets you replace one driver with another without changing the rest of your
application. If a driver doesn't behave as documented, that's a bug, and you can
report it as an issue in the repository of its library.

??? note "Future testing goals"

    - **Simulate whole microcontrollers.** We plan to use
      [Renode](https://renode.io), which can simulate a microcontroller together
      with its peripherals. This will let us test our drivers more thoroughly
      without a board.
    - **Emulate more processors.** We hope to run tests for other processors in
      an emulator too, such as RISC-V.
    - **Run the unit tests on the microcontroller.** We're looking into running
      them, or smaller versions of them, on the microcontroller itself.

## 🔁 Can I use different major versions of libhal together?

- **libhal 4 and libhal 5:** no.
- **libhal 5 and later versions:** that's the plan.

libhal 4 and libhal 5 have many classes with the same names, such as `hal::i2c`,
`hal::input_pin` and `hal::output_pin`, and the compiler can't tell the two
versions apart.

The other libraries have their own version numbers. For example, libhal-util 6
and libhal-sensor 2 are made for libhal 5, and libhal-util 5 and libhal-sensor 1
are made for libhal 4. [This table](../index.md#library-versions) shows which
version of each library to use.

Since libhal 5, each class has the major version [at the end of its
namespace](../contributor_guide/style.md#s46-versioned-inline-namespaces).
`hal::i2c` is short for `hal::v5::i2c`, and `hal::usb::control_endpoint` is
short for `hal::usb::v5::control_endpoint`. This allows an application to
contain the classes of both libhal 5 and libhal 6.

**The interfaces of the two versions still won't be compatible.** To pass a
libhal 6 I2C bus to a driver for libhal 5, you need an adapter, which is a small
class that implements the libhal 5 interface and passes each call to the libhal
6 object. libhal 6 doesn't exist yet, so you can't do this today.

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

**Yes, and we encourage it.** Anyone can [create a
library](../contributor_guide/device_library.md) with drivers that use libhal's
interfaces, and share it or sell it. You don't have to publish the source code,
so a company can also distribute its drivers as a compiled library.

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
