# 📦 Creating a Device Library

A **device library** is a Conan package with drivers for devices that you
connect to a microcontroller, such as sensors and displays. Its drivers only use
libhal's interfaces, so they work on every platform. This page shows how to
create one from a template, and how to use it in an application.

A [platform library](ecosystem.md#platform-libraries), such as `libhal-arm-mcu`,
is different. It contains the drivers for the hardware inside a microcontroller,
so it only works on that platform.

Most drivers belong in a library that already exists. [Writing a
Driver](writing_a_driver.md) shows how to add one. Create a new device library
if:

- your drivers are private, such as those for your company's or your team's own
  hardware
- no libhal library fits the kind of device. [Ask
  us](https://github.com/libhal/libhal/issues) first if you want it to be part
  of the libhal organization.

## ✨ **Template:** Creating the files

Install the tools with [Getting Started](../getting_started.md) first. If you
already did that some time ago, run `conan hal update` to get the newest
templates.

This creates a library named `garden`, in a new folder with the same name:

```bash
conan new libhal_library -d name=garden -o garden
cd garden
```

```text
garden/
├── conanfile.py               The recipe: how to build and package it
├── CMakeLists.txt             The list of source files
├── .clang-tidy                The linter's settings
├── modules/
│   ├── garden.cppm            The module that applications import
│   └── example_led.cppm       The API of the example driver
├── src/
│   └── example_led.cpp        The implementation of the example driver
├── tests/
│   └── example_led.test.cpp   The unit tests of the example driver
└── test_package/              A small program that uses the package
```

The library already works. Build it for your computer, which also runs the unit
tests and clang-tidy:

=== "macOS"

    ```bash
    conan build . -pr:a hal/tc/llvm-23 -pr hal/os/mac_arm --build=missing
    ```

=== "Linux"

    ```bash
    conan build . -pr:a hal/tc/llvm-23 -pr hal/os/linux_x86_64 --build=missing
    ```

`example_led` only shows where everything goes. Delete it, and write your own
drivers. The next sections show how.

## 🧩 **Modules:** Replacing the example

As an example of your own driver, this page adds one for an analog soil moisture
probe, whose voltage rises as the soil gets wetter. First, delete the three
files of `example_led`.

The whole library is one module. Each driver is a **partition** of it, and the
main module file, `modules/garden.cppm`, exports all of them. Replace
`example_led` with the new driver:

```cpp
export module garden;

export import :soil_probe;
```

A partition contains the API of one driver. This is `modules/soil_probe.cppm`:

```cpp
export module garden:soil_probe;

import hal;

namespace garden::inline v1 {
/**
 * @brief Measures how wet soil is with an analog soil moisture probe
 *
 * The probe's output voltage rises as the soil gets wetter.
 *
 * Usage:
 *
 * ```cpp
 * garden::soil_probe probe(adc, { .dry = 0.1f, .wet = 0.7f });
 * auto const percent = hal::rescale(probe.moisture(), { 0, 100 });
 * ```
 */
export class soil_probe final
{
public:
  /// What the ADC reads at both ends of the probe's range
  struct settings
  {
    /// The reading in dry air
    hal::upercent16 dry;
    /// The reading in a glass of water
    hal::upercent16 wet;
  };

  /**
   * @brief Create a driver for the probe on one ADC channel
   *
   * @param p_adc - the channel that the probe's output is connected to
   * @param p_settings - the probe's readings when it's dry and wet
   * @throws hal::argument_out_of_domain - if `wet` isn't above `dry`
   */
  soil_probe(hal::ref<hal::adc16> p_adc [[clang::lifetimebound]],
             settings const& p_settings);

  /**
   * @brief Measure how wet the soil is
   *
   * @return hal::upercent16 - 0% is as dry as air and 100% is as wet as water
   */
  [[nodiscard]] hal::upercent16 moisture();

private:
  hal::ref<hal::adc16> m_adc;
  settings m_settings;
};
}  // namespace garden::inline v1
```

Choose your own namespace for a private library. `hal::` is only for the
libraries of the libhal organization. `inline namespace v1` puts the major
version in the mangled names of the functions, so the linker never mixes two
major versions. Callers still write `garden::soil_probe`.

The implementation, `src/soil_probe.cpp`, is a normal source file that belongs
to the module:

```cpp
module garden;

import std;
import hal;

namespace garden::inline v1 {
soil_probe::soil_probe(hal::ref<hal::adc16> p_adc, settings const& p_settings)
  : m_adc(p_adc)
  , m_settings(p_settings)
{
  if (p_settings.wet.value() <= p_settings.dry.value()) {
    throw hal::argument_out_of_domain(this);
  }
}

hal::upercent16 soil_probe::moisture()
{
  hal::u16 const reading = m_adc->read().value();
  // Also clamps readings outside the range to 0% or 100%
  return hal::scale{ reading, m_settings.dry.value(), m_settings.wet.value() };
}
}  // namespace garden::inline v1
```

The [Driver Guidelines](driver_guidelines.md) explain how to design the API of a
driver.

## 🧪 **Unit Tests:** Checking the drivers on your computer

The driver only uses the `hal::adc16` interface, so a test can replace the
hardware with a mock. `hal::lambda_adc16` is a mock from `libhal-util`, which
calls a lambda for each reading:

```cpp
import std;

import hal;
import hal.util;
import garden;

#include <boost/ut.hpp>

int main()
{
  using namespace boost::ut;

  "moisture() is between the dry and the wet reading"_test = []() {
    // Setup
    hal::upercent16 reading = 0.4f;  // Halfway between dry and wet
    hal::lambda_adc16 adc([&reading]() { return reading; });
    garden::soil_probe probe(adc, { .dry = 0.1f, .wet = 0.7f });

    // Exercise
    auto const damp = probe.moisture();
    reading = 0.0f;  // Below the dry reading
    auto const dry = probe.moisture();
    reading = 0.7f;
    auto const wet = probe.moisture();

    // Verify
    expect(that % 50 == hal::rescale(damp, { 0, 100 }));
    expect(that % 0 == hal::rescale(dry, { 0, 100 }));
    expect(that % 100 == hal::rescale(wet, { 0, 100 }));
  };

  "the constructor throws if dry and wet are swapped"_test = []() {
    // Setup
    hal::lambda_adc16 adc([]() { return hal::upercent16(0.5f); });

    // Exercise + Verify
    expect(throws<hal::argument_out_of_domain>([&adc]() {
      garden::soil_probe probe(adc, { .dry = 0.7f, .wet = 0.1f });
    }));
  };
}
```

Put `#include <boost/ut.hpp>` after the imports, because Clang will report
errors if `import std` comes after a header of the standard library.

## 🏗️ **CMake:** Listing the files

`CMakeLists.txt` lists the files of the library. Replace `example_led` there
too. `TEST_NAMES` only needs the name, which stands for
`tests/soil_probe.test.cpp`:

```cmake
libhal_add_library(garden
    MODULES
        modules/garden.cppm
        modules/soil_probe.cppm
    SOURCES
        src/soil_probe.cpp
)

libhal_add_tests(garden
    TEST_NAMES
        soil_probe
    # The rest stays the same
)
```

The functions that start with `libhal_` come from
[libhal-cmake-util](https://github.com/libhal/libhal-cmake-util).

Then run the `conan build` command again, which also runs the new tests.

## 🧾 **Recipe:** Changing the dependencies

`conanfile.py` contains the name of the package, its description and its
dependencies. Add a `license` if other people use the library. The template
depends on the two libraries that nearly every driver needs:

```python
def requirements(self):
    self.requires("libhal/[>=5.0.0-alpha.50 <6, include_prerelease]",
                  transitive_headers=True)
    self.requires("libhal-util/[>=6.0.0-alpha.35 <7, include_prerelease]",
                  transitive_headers=True)
```

- **`transitive_headers=True`** gives applications access to the dependency too.
  They need it, because the interface of `garden` imports `hal`.
- **`include_prerelease`** allows alpha versions. libhal 5 only has alpha
  versions so far.
- **Never add a platform library,** such as `libhal-arm-mcu`. The application
  chooses the platform, and gives your drivers the interfaces that they need.

## 📮 **Package:** Creating it for a microcontroller

The unit tests use the source files, so they pass even if a file is missing from
the package. The small application in `test_package/` finds this, because it
only uses the package. Conan builds it each time that it creates the package.

Its `main.cpp` still uses `example_led`, so change it to use your driver once:

```cpp
import hal;
import hal.util;
import garden;

int main()
{
  hal::lambda_adc16 adc([]() { return hal::upercent16(0.5f); });
  garden::soil_probe probe(adc, { .dry = 0.1f, .wet = 0.7f });
  return probe.moisture().value() > 0 ? 0 : 1;
}
```

Create the package for the microcontroller that your application uses:

```bash
conan create . -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8 --build=missing
```

`conan build` leaves the result in the `build/` folder. `conan create` puts a
package in Conan's cache on your computer, where applications find it.

## 🔌 **Using It:** Adding the library to an application

Add the package to `requirements()` in the application's `conanfile.py`:

```python
self.requires("garden/latest")
```

Then find and link it in the application's `CMakeLists.txt`:

```cmake
find_package(garden REQUIRED)

target_link_libraries(my_app PRIVATE garden::garden)
```

The application can now import it:

```cpp
import garden;

garden::soil_probe probe(adc, { .dry = 0.1f, .wet = 0.7f });
auto const percent = hal::rescale(probe.moisture(), { 0, 100 });
```

`latest` is the version that `set_version()` uses if you don't give one. After
you change the library, run `conan create` again and rebuild the application.

## 🏷️ **Releases:** Publishing a version

Applications of other people need a version that doesn't change. Give it to
`conan create`, then upload the package to a Conan server:

```bash
conan create . --version=1.0.0 -pr:a hal/tc/llvm-23 -pr hal/mcu/stm32f103c8
conan upload garden/1.0.0 -r=my-server
```

A package is only built for one kind of processor, such as the Cortex-M3, and
one build type. For any other combination, the application needs
`--build=missing`, which builds the library from the source files that are
uploaded with the recipe.

Follow [semantic versioning](https://semver.org): increase the major version for
a change that breaks existing code, the minor version for a new feature, and the
patch version for a fix. For a new major version, also change `v1` in the
namespace.

A library in the libhal organization has a few more parts:

- The files are in a folder for the major version, such as `v1/`. See [Version
  folders](ecosystem.md#version-folders).
- GitHub builds each pull request, and publishes each release. Copy the
  [workflows of libhal-sensor][workflows].
- Each C++ file starts with the license header, and the repo has the files
  `LICENSE` and `NOTICE`.
- The [API docs](https://libhal.github.io/api/) are generated from the folder
  `docs/`.

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "Module 'garden:soil_probe' not found"

    The file is missing from `MODULES` in `CMakeLists.txt`. If it's there, check
    that the name after `export module` matches the name in `export import`.

??? failure "The application still uses the old version of the library"

    Its build folder can still contain the path of the old package. Delete the
    application's `build/` folder and build it again.

??? failure "Conan can't find a package for the microcontroller"

    The package only exists for the profiles that you gave to `conan create`.
    Add `--build=missing` to the command that builds the application.

??? failure "find_package() can't find the library"

    The name in `find_package()` is the name of the CMake library, unless you
    set another one with `PACKAGE_NAME` in `libhal_install_library()`. Also
    check that `package_info()` in the recipe is the same as in the template. It
    makes `find_package()` use the CMake files from the package, which contain
    the list of modules.

??? failure "Conan can't find the template"

    Your templates are older than this one. Update them with `conan hal update`.

[workflows]: https://github.com/libhal/libhal-sensor/tree/main/.github/workflows
