# 📦 Creating a Library

A libhal library is a C++ library in a Conan package, whose drivers work on
every platform. This page shows how to create one from an empty folder, with a
driver, unit tests and a package that applications can use.

Most drivers belong in a library that already exists. [Writing a
Driver](writing_a_driver.md) shows how to add one. Create a new library if:

- your drivers are private, such as those for your company's or your team's own
  hardware
- no libhal library fits the kind of device. [Ask
  us](https://github.com/libhal/libhal/issues) first if you want it to be part
  of the libhal organization.

The example is a library named `garden`, with a driver for an analog soil
moisture probe. The voltage of the probe rises as the soil gets wetter.

## 📁 **Files:** What a library contains

```text
garden/
├── conanfile.py               The recipe: how to build and package it
├── CMakeLists.txt             The list of source files
├── .clang-tidy                The linter's settings (optional)
├── modules/
│   ├── garden.cppm            The module that applications import
│   └── soil_probe.cppm        The API of a driver
├── src/
│   └── soil_probe.cpp         The implementation of the driver
├── tests/
│   └── soil_probe.test.cpp    The unit tests of the driver
└── test_package/              A small program that uses the package
    ├── conanfile.py
    ├── CMakeLists.txt
    └── main.cpp
```

Before you start, install the tools with [Getting
Started](../getting_started.md). You need the same compiler and Conan profiles
as for an application.

## 🧾 **Recipe:** Writing conanfile.py

The recipe tells Conan the name of the package, what it depends on, and how to
build it:

```python
from conan import ConanFile
from conan.errors import ConanInvalidConfiguration
from conan.tools.build import check_min_cppstd
from conan.tools.cmake import CMake, CMakeDeps, CMakeToolchain, cmake_layout


class garden_conan(ConanFile):
    name = "garden"
    license = "Apache-2.0"
    description = "Device drivers for gardens, for libhal 5"
    settings = "compiler", "build_type", "os", "arch"
    exports_sources = "modules/*", "src/*", "tests/*", "CMakeLists.txt"
    package_type = "static-library"

    def set_version(self):
        # Used if the command line doesn't give a version
        if not self.version:
            self.version = "latest"

    def validate(self):
        check_min_cppstd(self, "23")
        if self.settings.compiler != "clang":
            raise ConanInvalidConfiguration("Use LLVM 23 or newer")

    def build_requirements(self):
        self.tool_requires("cmake/[^4.5.0]")
        self.tool_requires("ninja/[^1.13.1]")
        self.tool_requires("libhal-cmake-util/[^5.0.17]")
        self.test_requires("boost-ext-ut/2.3.1")

    def requirements(self):
        self.requires("libhal/[>=5.0.0-alpha.50 <6, include_prerelease]",
                      transitive_headers=True)
        self.requires("libhal-util/[>=6.0.0-alpha.35 <7, include_prerelease]",
                      transitive_headers=True)

    def layout(self):
        # One build folder for each platform
        cmake_layout(self, build_folder=(
            f"build/{self.settings.os}-{self.settings.arch}"))

    def generate(self):
        toolchain = CMakeToolchain(self)
        toolchain.generator = "Ninja"
        toolchain.generate()
        CMakeDeps(self).generate()

    def build(self):
        cmake = CMake(self)
        cmake.configure()
        cmake.build()
        if not self.conf.get("tools.build:skip_test", default=False):
            cmake.ctest(["--output-on-failure"])

    def package(self):
        CMake(self).install()

    def package_info(self):
        # libhal_install_library() already creates the files that
        # find_package() looks for, so Conan must not generate its own
        self.cpp_info.set_property("cmake_find_mode", "none")
        self.cpp_info.builddirs.append("lib/cmake")
```

These parts are specific to libraries with C++ modules, or to libhal:

- **`transitive_headers=True`** gives applications access to `libhal` and
  `libhal-util` too. They need them, because the interface of `garden` imports
  `hal`.
- **`include_prerelease`** allows alpha versions. libhal 5 only has alpha
  versions so far.
- **`requirements()` never lists a platform library,** such as `libhal-arm-mcu`.
  The application chooses the platform, and gives your drivers the interfaces
  that they need.
- **`cmake_find_mode` and `builddirs`** make `find_package()` use the CMake
  files from the package. They contain the list of modules, which the files that
  Conan generates don't.

## 🏗️ **CMake:** Listing the files

The functions that start with `libhal_` come from
[libhal-cmake-util](https://github.com/libhal/libhal-cmake-util):

```cmake
cmake_minimum_required(VERSION 4.5)
project(garden LANGUAGES CXX)

find_package(LibhalCMakeUtil REQUIRED)
find_package(libhal REQUIRED)
find_package(libhal-util REQUIRED)

libhal_project_init()

libhal_add_library(garden
    MODULES
        modules/garden.cppm
        modules/soil_probe.cppm
    SOURCES
        src/soil_probe.cpp
)

target_link_libraries(garden
    PUBLIC
        libhal::libhal
        libhal::util
)

libhal_apply_compile_options(garden)
libhal_install_library(garden NAMESPACE garden)

libhal_add_tests(garden
    TEST_NAMES
        soil_probe
    LINK_LIBRARIES
        libhal::libhal
        libhal::util
    PACKAGES
        libhal
        libhal-util
)
```

- **`libhal_project_init()`** checks that CMake uses Ninja, which C++ modules
  need, and sets up clang-tidy. Call it before you create a library.
- **`libhal_add_library()`** creates a static library. A new driver adds one
  file to `MODULES` and one to `SOURCES`.
- **`libhal_apply_compile_options()`** adds libhal's warnings and compiler
  options.
- **`libhal_install_library()`** puts the library, its modules and its CMake
  files in the package. `NAMESPACE garden` names the target `garden::garden`.
- **`libhal_add_tests()`** creates one executable for each name. The name
  `soil_probe` stands for `tests/soil_probe.test.cpp`.

## 🧩 **Modules:** Declaring the drivers

The whole library is one module. Each driver is a **partition** of it, and the
main module file exports all of them:

```cpp
export module garden;

export import :soil_probe;
```

A partition contains the API of one driver:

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

The implementation is a normal source file that belongs to the module:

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

Put `#include <boost/ut.hpp>` after the imports, because Clang can report errors
if `import std` comes after a header of the standard library.

Build the library for your computer, which also runs the tests and clang-tidy:

=== "macOS"

    ```bash
    conan build . -pr:a hal/tc/llvm-23 -pr hal/os/mac_arm --build=missing
    ```

=== "Linux"

    ```bash
    conan build . -pr:a hal/tc/llvm-23 -pr hal/os/linux_x86_64 --build=missing
    ```

clang-tidy only runs if there is a `.clang-tidy` file next to `CMakeLists.txt`.
To use libhal's rules, copy the one from [libhal-sensor][clang_tidy].

## 📮 **Test Package:** Checking the package

The unit tests use the source files, so they pass even if the package is
incomplete. For example, `package_info()` can be wrong. The folder
`test_package/` has a small application that only uses the package. Conan builds
it each time that it creates the package.

Its `main.cpp` uses each driver once:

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
                self.run(str(Path(self.cpp.build.bindir) / "test_package"),
                         env="conanrun")
    ```

    `test_package/CMakeLists.txt`:

    ```cmake
    cmake_minimum_required(VERSION 4.5)
    project(test_package LANGUAGES CXX)

    find_package(LibhalCMakeUtil REQUIRED)
    find_package(garden REQUIRED)

    libhal_project_init()

    add_executable(test_package main.cpp)
    target_compile_features(test_package PRIVATE cxx_std_23)
    target_compile_options(test_package PRIVATE -fno-rtti)
    target_link_libraries(test_package PRIVATE garden::garden)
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

A package is only built for one kind of processor, such as the Cortex-M3, and one
build type. For any other combination, the application needs `--build=missing`,
which builds the library from the source files that are uploaded with the recipe.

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
    set another one with `PACKAGE_NAME` in `libhal_install_library()`. The
    recipe also needs both lines in `package_info()`.

[clang_tidy]: https://github.com/libhal/libhal-sensor/blob/main/v2/.clang-tidy
[workflows]: https://github.com/libhal/libhal-sensor/tree/main/.github/workflows
