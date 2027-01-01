<div align="center">
<img style="height:200px" src="https://raw.githubusercontent.com/libhal/.github/main/profile/logo.png">
<h1>Welcome to libhal</h1>
</div>

## Abstract

libhal exists to make hardware drivers **🚚 portable**, **🦾 flexible**,
**📦 accessible**, and **🍰 easy to use**. libhal seeks to provide a foundation
for embedded drivers, allowing those drivers to be used across different
processors, microcontrollers, systems, and devices.

The design philosophy of libhal is to be:

1. Portable & Cross Platform
2. General
3. Fast & Compact
4. Minimalist
5. Safe, Reliable, Tested & Testable
6. Build Time Conscious
7. OS Agnostic

## The Basics

libhal, at its core, is simply a set of interfaces that correspond to hardware
devices and peripherals. These interfaces use runtime polymorphism in order to
decouple application logic from driver implementation details. This decoupling
enables applications to run on any platform device that has the necessary
components available.

For example, this program blinks an LED and prints a count. `main.cpp` only uses
the `hal::output_pin` interface, so it doesn't know which microcontroller it's
running on. `resource_list.cppm` lists the drivers the application needs, and
each board has a file in `platforms/` that makes them. To run the same
application on another board, you add a file for that board.

=== "main.cpp"

    ```C++
    #include <cinttypes>

    import std;

    import hal;
    import hal.util;
    import resource_list;

    int main()
    {
      std::set_terminate(terminate_handler);
      initialize_platform();

      using namespace std::chrono_literals;

      auto led = resources::status_led();

      // Toggle the status LED and print a count every half second
      for (hal::u32 count = 0; true; count++) {
        led->level(not led->level());
        std::printf("count = %" PRIu32 "\n", count);
        hal::sleep_for(500ms);
      }
    }
    ```

=== "resource_list.cppm"

    ```C++
    export module resource_list;

    import hal;

    // Each board's file in platforms/ implements these functions
    export namespace resources {
    hal::static_ref<hal::steady_clock> clock();
    hal::static_ref<hal::output_pin> status_led();
    hal::static_ref<hal::serial> console();
    }  // namespace resources

    export void initialize_platform();

    export extern "C++" [[noreturn]] void terminate_handler() noexcept;
    ```

=== "platforms/stm32f103c8.cpp"

    ```C++
    module resource_list;

    import std;

    import hal;
    import hal.arm_mcu.stm32f1;
    import hal.arm_mcu.cortex_m;

    namespace resources {
    hal::static_ref<hal::steady_clock> clock()
    {
      static hal::cortex_m::dwt_counter counter(
        hal::stm32f1::frequency(hal::stm32f1::peripheral::cpu));
      return counter;
    }

    hal::static_ref<hal::output_pin> status_led()
    {
      static hal::stm32f1::output_pin led({ .port = 'C', .pin = 13 });
      return led;
    }

    hal::static_ref<hal::serial> console()
    {
      // USART1: TX on PA9, RX on PA10
      static std::array<hal::byte, 128> receive_buffer{};
      static hal::stm32f1::usart usart1(hal::stm32f1::peripheral::usart1,
                                        receive_buffer);
      return usart1;
    }
    }  // namespace resources

    // initialize_platform() sets up the clocks and interrupts here
    ```

[🚀 Getting Started](getting_started.md) shows how to create this application,
build it and run it on a board.

## Library versions

These docs are for libhal 5. The version menu at the top of the page has the
docs of other major versions. Every libhal library has its own version number,
so use the ones that go together:

| Library | With libhal 5 (alpha) | With libhal 4 |
| --- | --- | --- |
| libhal-util | 6 | 5 |
| libhal-arm-mcu | 2 | 1 |
| libhal-actuator | 2 | 1 |
| libhal-display | 2 | 1 |
| libhal-expander | 2 | 1 |
| libhal-input | Not released yet | 1 |
| libhal-micromod | 2 | 1 |
| libhal-sensor | 2 | 1 |
| libhal-usb | 0 | None |

- **We aim to release libhal 5 by February 2027.** Until then, its APIs can
  still change.
- **libhal 4 won't get any more updates after June 2027.** [Moving from libhal
  4](user_guide/moving_from_libhal_4.md) shows how to switch.

## Support

- [libhal discord](https://discord.gg/p5A6vzv8tm) server (preferred)
- [GitHub issues](https://github.com/libhal/libhal/issues)
- [Cpplang Slack](https://cpplang.slack.com/) #embedded channel

## Distribution

- Packages come from libhal's own [Conan](https://conan.io/) repository, which
  [Getting Started](getting_started.md) sets up
- Source code is hosted on [GitHub](https://github.com/libhal/libhal)

# Sponsorships

---

![JFrog
Logo](https://speedmedia.jfrog.com/08612fe1-9391-4cf3-ac1a-6dd49c36b276/https://media.jfrog.com/wp-content/uploads/2021/10/27101222/jfrog-logo_cmm.svg){ align=left }

We are proud to be sponsored by [JFrog](https://jfrog.com/). JFrog generously
provides us with free artifact management, security, and CI/CD tools, allowing
us to focus on the success of our project.

We are grateful for their support and contribution to the open source community.
Thank you, JFrog!

For more information about JFrog's community initiatives, visit their [Giving
Back](https://jfrog.com/community/giving-back/) page.

---
