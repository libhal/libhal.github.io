---
search:
  exclude: true
---

# 🛹 Creating a Board Library

!!! warning "This page is still changing"

    The information below is mostly correct, but some parts will change. These
    questions don't have a final answer yet:

    - How can one library support boards with different platforms, such as Arm
      and RISC-V, and only depend on the platform library that a board needs?
    - How does the library check that the platform in the Conan profile fits the
      board?

    For now, this page only covers boards that all have the same platform.

A board library contains the drivers of one circuit board. It knows which pin
the LED is connected to, how fast the crystal is, and which I2C peripheral goes
to the sensor connector. An application then uses `rover_board::status_led()`,
and doesn't need to know that this is pin PC13 of an STM32F103.

[libhal-micromod](https://github.com/libhal/libhal-micromod) is a board library
for the processor boards of SparkFun's MicroMod system. This page shows how to
create one for your own board. The example is the controller board of a rover,
which has an STM32F103C8, an LED, a connector for I2C sensors, two motor outputs
and a USB connector.

??? question "Do I need a board library?"

    Create one if several applications use the same board, or if other people
    write applications for it.

    For a single application, you don't need a library. The application from
    [Getting Started](../getting_started.md) has the same code in
    `platforms/<board>.cpp`. You can move it to a library later.

## 🗺️ **Dependencies:** What the application sees

The board library constructs the drivers of a [platform
library](ecosystem.md#platform-libraries), and only gives the application
libhal's interfaces:

```mermaid
flowchart TD
  app["Application"]
  board["Board library<br>rover-board"]
  platform["Platform library<br>libhal-arm-mcu"]
  core["libhal<br>The interfaces"]
  app --> board & core
  board --> platform & core
  platform --> core
```

The application never imports `libhal-arm-mcu`. If a later version of the board
has another microcontroller, only the board library changes.

## 📁 **Files:** What a board library contains

```text
rover-board/
├── conanfile.py                 The recipe: how to build and package it
├── CMakeLists.txt               The list of source files
├── modules/
│   └── rover_board.cppm         What the board has
├── src/
│   ├── drivers.cpp              The drivers and their pins
│   └── initialize_platform.cpp  The clocks and interrupts
└── test_package/                A small application that uses the package
```

## 🧩 **Module:** Declaring what the board has

The module has one function for each part of the board:

```cpp
export module rover_board;

import hal;

namespace rover_board::inline v1 {
/// Set up the clocks, the interrupts and `hal::sleep_for()`. Call this once, at
/// the start of `main()`, before any other function here.
export void initialize_platform();

/// Counts processor cycles
export [[nodiscard]] hal::static_ref<hal::steady_clock> clock();

/// The green LED. A high level turns it on.
export [[nodiscard]] hal::static_ref<hal::output_pin> status_led();

/// The I2C bus of the sensor connector
export [[nodiscard]] hal::static_ref<hal::i2c> sensor_bus();

/// The outputs of the motor connector: channel 0 is the left motor, and
/// channel 1 is the right one. Both share one frequency.
export [[nodiscard]] hal::static_ref<hal::pwm16> motors();

/**
 * @brief The serial port of the USB connector
 *
 * @param p_receive_buffer - where received bytes go. The port keeps the buffer
 * of the first call.
 */
export [[nodiscard]] hal::static_ref<hal::serial> console(
  hal::static_span<hal::byte> p_receive_buffer);
}  // namespace rover_board::inline v1
```

- **Name the functions after the board,** not after the chip. Use the label
  that's printed on the board or in its schematic, such as `sensor_bus()`, not
  `i2c1()`.
- **Return an interface** in a [`hal::static_ref`][static_ref], not the class of
  the driver. A `static_ref` is a reference to an object that exists for the
  rest of the program.
- **Let the application provide the buffers.** Only the application knows how
  many bytes it has to store. [`hal::static_span`][static_span] only accepts
  memory that exists for the rest of the program.
- **Document what a person who connects something needs to know,** such as which
  level turns on the LED, and which outputs share a frequency.

## 🔌 **Drivers:** Connecting them to the pins

Each function constructs its driver in a `static` variable, and returns a
reference to it:

```cpp
module rover_board;

import std;
import hal;
import hal.arm_mcu.cortex_m;
import hal.arm_mcu.stm32f1;

namespace rover_board::inline v1 {
hal::static_ref<hal::steady_clock> clock()
{
  static hal::cortex_m::dwt_counter counter(
    hal::stm32f1::frequency(hal::stm32f1::peripheral::cpu));
  return counter;
}

hal::static_ref<hal::output_pin> status_led()
{
  static hal::stm32f1::output_pin led(hal::stm32f1::pc13);
  return led;
}

hal::static_ref<hal::i2c> sensor_bus()
{
  static hal::stm32f1::polled_i2c i2c1(hal::stm32f1::peripheral::i2c1, clock());
  return i2c1;
}

hal::static_ref<hal::pwm16> motors()
{
  using mp_units::si::unit_symbols::kHz;
  static hal::stm32f1::pwm<hal::stm32f1::timer3::pb4, hal::stm32f1::timer3::pb5>
    timer3({ .frequency = 20 * kHz });
  return timer3;
}

hal::static_ref<hal::serial> console(
  hal::static_span<hal::byte> p_receive_buffer)
{
  static hal::stm32f1::usart usart1(hal::stm32f1::peripheral::usart1,
                                    p_receive_buffer.get());
  return usart1;
}
}  // namespace rover_board::inline v1
```

A `static` variable in a function is constructed the first time that the
function is called. This has three advantages:

- **The order is always correct.** `sensor_bus()` needs the clock and calls
  `clock()`, which constructs it first. The drivers are also constructed after
  `initialize_platform()`, so they calculate their settings with the final clock
  speeds.
- **The application only pays for what it uses.** The linker removes the
  functions that nobody calls, and the memory of their drivers.
- **Conflicts are found.** If two parts of the board share a pin or a
  peripheral, the constructor of the second driver throws
  `hal::device_or_resource_busy`.

Don't call these functions for the first time in an interrupt, because the
constructor of a driver can take a long time. Call them once in `main()`, and
keep what they return.

??? question "Can I allocate the drivers instead?"

    Yes, but we recommend `hal::static_ref`. It works without a heap, and the
    linker reports how much memory the drivers need.

    To allocate a driver, take a `hal::allocator`, which is libhal's name for
    `std::pmr::polymorphic_allocator<>`. Then return a [`hal::owner`][owner]:

    ```cpp
    hal::owner<hal::i2c> sensor_bus(hal::allocator p_allocator)
    {
      return hal::make_owner<hal::stm32f1::polled_i2c>(
        p_allocator, hal::stm32f1::peripheral::i2c1, clock());
    }
    ```

    The application determines where the memory comes from. It has to keep the
    owner for as long as it uses the driver, because the owner destroys the
    driver and frees its memory at the end of its lifetime. Each call constructs
    a new driver, so call the function only once.

## 🚀 **Initialization:** Setting up the chip

`initialize_platform()` prepares everything that the drivers depend on:

```cpp
module rover_board;

import std;
import hal;
import hal.arm_mcu.cortex_m;
import hal.arm_mcu.stm32f1;

namespace rover_board::inline v1 {
void initialize_platform()
{
  using mp_units::si::unit_symbols::MHz;

  // 1. Interrupts
  hal::cortex_m::initialize_interrupts<hal::stm32f1::irq::max>();

  // 2. Clocks: the board's 8 MHz crystal times 9 is 72 MHz
  hal::stm32f1::configure_clocks(hal::stm32f1::clock_tree{
    .high_speed_external = 8 * MHz,
    .pll = {
      .enable = true,
      .source = hal::stm32f1::pll_source::high_speed_external,
      .multiply = hal::stm32f1::pll_multiply::multiply_by_9,
    },
    .system_clock = hal::stm32f1::system_clock_select::pll,
    .ahb = {
      .divider = hal::stm32f1::ahb_divider::divide_by_1,
      .apb1 = {
        .divider = hal::stm32f1::apb_divider::divide_by_2,
      },
      .apb2 = {
        .divider = hal::stm32f1::apb_divider::divide_by_1,
      },
    },
  });

  // 3. Pins: use PB3, PB4 and PA15 for the board instead of JTAG
  hal::stm32f1::release_jtag_pins();

  // 4. Waiting: hal::sleep_for() puts the processor to sleep
  auto const cpu_frequency =
    hal::stm32f1::frequency(hal::stm32f1::peripheral::cpu);
  static hal::cortex_m::systick_timer timer(cpu_frequency);
  static hal::cortex_m::dwt_counter wait_clock(cpu_frequency);
  static hal::cortex_m::wfi_waiter waiter(timer, wait_clock);
}
}  // namespace rover_board::inline v1
```

1. **Interrupts.** This copies the table of interrupt handlers to RAM, so that
   drivers can add their handlers.
2. **Clocks.** The microcontroller starts with a slow internal clock. The
   settings depend on the crystal of the board, and on the limits in the
   datasheet of the chip.
3. **Pins.** Some pins have a special function after a reset, such as JTAG,
   which has to be turned off before they can be used.
4. **Waiting.** This is what `hal::sleep_for()` and the drivers use to
   [wait](../user_guide/waiting.md). It needs the final clock speed, so it comes
   after the clocks. The waiter gets a clock object of its own, because an
   application can use `clock()` in an interrupt.

Don't construct the other drivers here, because this would result in the
application having to pay for drivers it may never use.

## 🧾 **Recipe:** Packaging the library

`conanfile.py` builds the library with CMake and creates a package:

```python
from conan import ConanFile
from conan.errors import ConanInvalidConfiguration
from conan.tools.build import check_min_cppstd
from conan.tools.cmake import CMake, CMakeDeps, CMakeToolchain, cmake_layout


class rover_board_conan(ConanFile):
    name = "rover-board"
    license = "Apache-2.0"
    description = "Board library for the rover's controller board"
    settings = "compiler", "build_type", "os", "arch"
    exports_sources = "modules/*", "src/*", "CMakeLists.txt"
    package_type = "static-library"

    def set_version(self):
        # Used if the command line doesn't give a version
        if not self.version:
            self.version = "latest"

    def validate(self):
        check_min_cppstd(self, "23")
        if self.settings.arch != "cortex-m3":
            raise ConanInvalidConfiguration(
                "The rover's board has an STM32F103C8, which is a cortex-m3")

    def build_requirements(self):
        self.tool_requires("cmake/[^4.5.0]")
        self.tool_requires("ninja/[^1.13.1]")
        self.tool_requires("libhal-cmake-util/[^5.0.17]")

    def requirements(self):
        self.requires("libhal/[>=5.0.0-alpha.50 <6, include_prerelease]",
                      transitive_headers=True)
        self.requires("libhal-util/[>=6.0.0-alpha.35 <7, include_prerelease]")
        self.requires(
            "libhal-arm-mcu/[>=2.0.0-alpha.23 <3, include_prerelease]")

    def package_id(self):
        # Build this library again whenever libhal-arm-mcu changes
        self.info.requires["libhal-arm-mcu"].full_version_mode()

    def layout(self):
        cmake_layout(self)

    def generate(self):
        toolchain = CMakeToolchain(self)
        toolchain.generator = "Ninja"
        toolchain.generate()
        CMakeDeps(self).generate()

    def build(self):
        cmake = CMake(self)
        cmake.configure()
        cmake.build()

    def package(self):
        CMake(self).install()

    def package_info(self):
        # libhal_install_library() already creates the files that
        # find_package() looks for, so Conan must not generate its own
        self.cpp_info.set_property("cmake_find_mode", "none")
        self.cpp_info.builddirs.append("lib/cmake")
```

Two parts are different from other libraries:

- **`validate()`** only accepts the processor of the board, so that nobody
  builds the library for the wrong one.
- **`package_id()`** makes Conan rebuild this library for every new version of
  `libhal-arm-mcu`. The library contains objects of that library's driver
  classes, so their size is compiled into it. If a new version changes the size
  of a class, a package that was built with the old size corrupts memory.

`CMakeLists.txt` lists the files, with the functions of
[libhal-cmake-util](https://github.com/libhal/libhal-cmake-util):

```cmake
cmake_minimum_required(VERSION 4.5)
project(rover_board LANGUAGES CXX)

find_package(LibhalCMakeUtil REQUIRED)
find_package(libhal REQUIRED)
find_package(libhal-util REQUIRED)
find_package(libhal-arm-mcu REQUIRED)

libhal_project_init()

libhal_add_library(rover_board
    MODULES
        modules/rover_board.cppm
    SOURCES
        src/initialize_platform.cpp
        src/drivers.cpp
)

target_link_libraries(rover_board
    PUBLIC
        libhal::libhal
    PRIVATE
        libhal::util
        libhal::arm-mcu
)

libhal_apply_compile_options(rover_board)
libhal_install_library(rover_board NAMESPACE rover PACKAGE_NAME rover-board)
```

`libhal` is `PUBLIC`, because the module of the board uses its interfaces. The
other two are `PRIVATE`, so the application can't use them by accident.

## 🧪 **Test Package:** Checking the board

Conan builds the application in `test_package/` each time that it creates the
package. A blinking LED is a good choice, because it also shows whether the
clock speed is correct:

```cpp
import std;
import hal;
import rover_board;

int main()
{
  using namespace std::chrono_literals;

  rover_board::initialize_platform();
  auto led = rover_board::status_led();

  while (true) {
    led->level(not led->level());
    hal::sleep_for(500ms);
  }
}
```

??? note "The recipe and the CMake file of the test package"

    `test_package/conanfile.py`:

    ```python
    from pathlib import Path

    from conan import ConanFile
    from conan.tools.build import can_run
    from conan.tools.cmake import CMake, CMakeDeps, CMakeToolchain, cmake_layout


    class test_package(ConanFile):
        settings = "compiler", "build_type", "os", "arch"

        def requirements(self):
            self.requires(self.tested_reference_str)

        def build_requirements(self):
            self.tool_requires("cmake/[^4.5.0]")
            self.tool_requires("ninja/[^1.13.1]")
            self.tool_requires("libhal-cmake-util/[^5.0.17]")

        def layout(self):
            cmake_layout(self)

        def generate(self):
            toolchain = CMakeToolchain(self)
            toolchain.generator = "Ninja"
            toolchain.generate()
            CMakeDeps(self).generate()

        def build(self):
            cmake = CMake(self)
            cmake.configure()
            cmake.build()

        def test(self):
            if can_run(self):
                program = Path(self.cpp.build.bindir) / "test_package"
                self.run(str(program.absolute()), env="conanrun")
    ```

    `test_package/CMakeLists.txt`:

    ```cmake
    cmake_minimum_required(VERSION 4.5)
    project(test_package LANGUAGES CXX)

    find_package(LibhalCMakeUtil REQUIRED)
    find_package(rover-board REQUIRED)

    libhal_project_init()

    add_executable(test_package main.cpp)
    target_compile_features(test_package PRIVATE cxx_std_23)
    target_compile_options(test_package PRIVATE -fno-rtti)
    target_link_libraries(test_package PRIVATE rover::rover_board)
    ```

Create the package:

```bash
conan create . -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8 --build=missing
```

This only proves that everything compiles and links. Write a small application
for each part of the board, and run it on the board:

- **LED:** it's on for 500 ms and off for 500 ms. If it's faster or slower, the
  clock settings are wrong.
- **Serial port:** the text is readable. If it isn't, check the clock settings
  too, because the baud rate depends on them.
- **I2C:** the [scanner](../hardware/i2c.md) finds a sensor that's connected.
- **PWM outputs and pins:** the signal is on the correct pin of the connector.
  Measure it with a multimeter or a logic analyzer.

## 📦 **Using It:** Writing an application for the board

Add the package to `requirements()` in the application's `conanfile.py`:

```python
self.requires("rover-board/latest")
```

Then find and link it in the application's `CMakeLists.txt`:

```cmake
find_package(rover-board REQUIRED)

target_link_libraries(my_app PRIVATE rover::rover_board)
```

The application gives the drivers of the board to its device drivers:

```cpp
rover_board::initialize_platform();

hal::sensor::tmp102 thermometer(rover_board::sensor_bus());
auto left_motor = rover_board::motors()->channels()[0];
```

## 🔀 **Board Versions:** Supporting several boards

Boards change over time. For example, version 2 of the rover's board has another
crystal. If the functions stay the same, both versions can share one library. An
option selects the version:

```python
BOARDS = ["rover-v1", "rover-v2"]


class rover_board_conan(ConanFile):
    options = {"board": BOARDS}

    def generate(self):
        toolchain = CMakeToolchain(self)
        toolchain.generator = "Ninja"
        toolchain.variables["ROVER_BOARD"] = str(self.options.board)
        toolchain.generate()
        CMakeDeps(self).generate()
```

CMake then chooses the source files that differ:

```cmake
if(ROVER_BOARD STREQUAL "rover-v1")
    set(board_sources src/initialize_platform_8mhz.cpp)
elseif(ROVER_BOARD STREQUAL "rover-v2")
    set(board_sources src/initialize_platform_16mhz.cpp)
endif()

libhal_add_library(rover_board
    MODULES
        modules/rover_board.cppm
    SOURCES
        src/drivers.cpp
        ${board_sources}
)
```

The option has no default value, so everyone has to state which board they have:

```bash
conan create . -o "&:board=rover-v2" -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8
```

If a version of the board doesn't have a part, leave its function undefined. An
application that uses it then gets a linker error with the name of the function,
instead of a failure on the board.

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The program stops in initialize_platform()"

    The external crystal may not start, or its frequency isn't the one in the
    clock settings. Compare the settings with the schematic. To check everything
    else first, leave out `configure_clocks()`. The chip then runs on its
    internal clock.

??? failure "A function throws hal::device_or_resource_busy"

    Two drivers use the same pin, timer or DMA channel. Find the parts of the
    board that share it. If the board can't use both at the same time, state
    this in the documentation of both functions.

??? failure "The serial port prints unreadable text"

    The clock speed doesn't match the settings, so the baud rate is wrong. Check
    the frequency of the crystal. Also make sure that `initialize_platform()` is
    called before the first call to `console()`.

??? failure "The linker reports an undefined symbol for a function of the board"

    The board that you selected doesn't have this part, or the source file with
    the function is missing from `CMakeLists.txt`.

[owner]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal5ownerE
[static_ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal10static_refE
[static_span]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal11static_spanE
