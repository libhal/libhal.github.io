# 🪤 Error Handling

Hardware can fail while your program is running. For example, a wire can come
loose, a chip can lose power, or a device can stop responding. libhal reports
these errors by throwing an **exception**. This page explains how your
application can handle them.

If you're writing a driver, see [Error Handling
Guidelines](../contributor_guide/error_handling_guidelines.md).

## 🎣 **Try and Catch:** Catching an error

For example, consider a freezer that stores vaccines. If its temperature sensor
fails, the freezer must still keep the vaccines at the correct temperature, so
it has a second sensor as a backup. This function reads the backup sensor if the
main sensor doesn't respond:

```cpp
hal::nanokelvin read_freezer(hal::temperature_sensor& p_main,
                             hal::temperature_sensor& p_backup)
{
  try {
    return p_main.read();
  } catch (hal::no_such_device const&) {
    return p_backup.read();
  }
}
```

- **`try`** contains the code that can throw an exception.
- **`catch`** contains the code that runs if an exception of the specified type
  is thrown. In this example, the type is
  [`hal::no_such_device`][no_such_device], which means that no device responded.

If no exception is thrown, the `catch` block is skipped.

## 🧗 **Unwinding:** What happens when something throws

When an exception is thrown, the current function stops, and so does each
function that called it, until one of them has a `catch` block with a matching
type. This is called **unwinding**:

<figure style="width: 100%; max-width: 430px">
--8<-- "assets/exception-unwinding.svg"
</figure>

The remaining code of `transaction()` and `read()` doesn't run. The objects that
these functions created are destroyed, so a lock that was locked is unlocked,
for example.

If no function catches the exception, your program terminates. See [Terminate
Handler](#terminate-handler-when-nothing-catches-it).

## 🏷️ **Exception Types:** What they mean

The type of an exception describes the cause of the error. These are the most
common types:

| Type | Cause | Possible solutions |
| --- | --- | --- |
| [`hal::no_such_device`][no_such_device] | No device responded | Check the power, the wiring and the address |
| [`hal::timed_out`][timed_out] | The operation took too long | Try again, or reset the device |
| [`hal::io_error`][io_error] | The data was corrupted during the transfer | Try again. If it happens repeatedly, check for loose or long wires. |
| [`hal::device_or_resource_busy`][busy] | Two parts of your program use the same resource, such as a pin | Correct your program |
| [`hal::operation_not_supported`][not_supported] | The hardware doesn't support the requested operation or settings | Use different settings |
| [`hal::argument_out_of_domain`][out_of_domain] | A parameter has a value that's never valid | Correct your program |

The full list is in the [API docs][error_api]. The documentation of each
function lists the exceptions that it can throw, and their causes.

All of these types are derived from [`hal::exception`][exception]. Catch this
type if your application handles every error in the same way:

```cpp
try {
  heater.level(sensor.read() < target);
} catch (hal::exception const&) {
  // Turning off the heater is safe for every error
  heater.level(false);
}
```

## 📍 **Recovery:** Where to catch

**Only catch an exception in code that can handle the error.**

A `try` block around every call makes your program larger and harder to read,
and most of this code can't handle the error in a useful way. For example, this
code hides the error from the rest of the program:

```cpp
// ❌ The display shows an old temperature, without any indication
try {
  temperature = sensor.read();
} catch (hal::exception const&) {
}
update_display(temperature);
```

Consider how your application should respond to an error. For example, a
thermostat can turn off its heater, and a robot can stop its motors. This
response is usually implemented in one place, close to the main loop, so a
single `try` block around the main loop is often sufficient.

### **Retries:** Trying again

Some errors are temporary, such as electrical noise. The operation can be
retried a few times, but the number of attempts should be limited, because other
errors, such as a broken wire, are permanent:

```cpp
hal::nanokelvin read_with_retries(hal::temperature_sensor& p_sensor)
{
  for (int tries = 0; tries < 3; tries++) {
    try {
      return p_sensor.read();
    } catch (hal::io_error const&) {
      hal::sleep_for(10ms);
    }
  }
  // The last attempt. If it fails, the exception is passed to the caller.
  return p_sensor.read();
}
```

### **Instance:** Finding out which device failed

The simplest way is to use a separate `try` block for each device, as in the
first example.

Alternatively, `instance()` returns the address of the object that threw the
exception, which can be compared to the addresses of your objects:

```cpp
try {
  left_wheel.power(speed);
  right_wheel.power(speed);
} catch (hal::exception const& p_error) {
  if (p_error.instance() == &left_wheel) {
    std::printf("The left motor failed\n");
  }
}
```

This isn't always the object that your code called. For example, if a sensor on
an I2C bus doesn't respond, the exception is thrown by the driver of the bus, so
`instance()` returns the address of the bus. In this case, the `address` of the
`hal::no_such_device` exception contains the sensor's address on the bus.

!!! warning "Only compare the address"

    Don't use the returned address to access the object, because the object may
    have been destroyed.

### **Error Names:** Printing the error

`what()` returns the name of the exception, which is useful for debugging:

```cpp
} catch (hal::exception const& p_error) {
  std::printf("%s\n", p_error.what());  // hal::timed_out
}
```

## 💥 **Terminate Handler:** When nothing catches it

If an exception isn't caught, C++ calls the **terminate handler**, and the
program ends. In a new application, this is the function `terminate_handler()`
in `runtime.cpp`. It blinks the status LED forever, which is useful during
development, because you can see that the program crashed.

A finished device should recover without help. Replace the handler with one that
does two things:

1. **Save what happened**, so that you can find the cause later. For example,
   save a number that identifies the part of the program that failed. Use memory
   that keeps its data during a reset, such as the backup registers of some
   chips.
2. **Reset the processor**, for example, with `hal::cortex_m::reset()`. The
   program then starts again from the beginning.

```cpp
void terminate_handler() noexcept
{
  save_crash_info();  // Your own function
  hal::cortex_m::reset();
}
```

**Only call functions that never throw.** For example, if a relay powers a
machine, you may want to turn it off before the reset, so that the machine
stops. Only do this if you know that controlling the relay's output pin can't
fail. Throwing an exception inside the terminate handler is dangerous, because
nothing can catch it, and the reset may never happen.

### **Startup:** Recovering after the reset

Design your application so that a reset can occur at any time. When it starts,
it should first put all of the hardware into a known state. For example, a robot
can turn the power of its motors and sensors off and on again:

```cpp
device_power.level(false);
hal::sleep_for(100ms);
device_power.level(true);
```

This also resets the device that caused the error. Then the application can
print the saved information, and continue as usual.

## ⏱️ **Performance:** Why libhal uses exceptions

**If errors are rare, a program needs fewer CPU cycles in total to do the same
work with exceptions than with returned errors.** Errors are usually returned
with a result type, such as `std::expected`, which contains either a
value or an error:

- **When a call succeeds**, exceptions cost nothing. With a result type, every
  function has to check the result of each call, even if there's no error.
- **When a call fails**, an exception costs more, because the program has to
  look up how to leave each function on the way to the `catch` block.

### **Benchmark:** Measured on an STM32F103

All of the numbers in this section were measured on an STM32F103, which has an
Arm Cortex-M3 processor. They're different on other chips.

These are the times for a call that goes through 10 functions, at 72 MHz:

| Result of the call | Exception | `std::expected` |
| --- | --- | --- |
| Success | 413 cycles | 554 cycles |
| Failure | 12,373 cycles (172 µs) | 529 cycles |

Each success saves 141 cycles, and each failure costs 11,844 more. In this
example, **the program needs fewer cycles in total with exceptions if fewer than
1 in 85 calls fail**.

This number depends on the clock speed and on how many functions the error goes
through. On the STM32F103, exceptions save cycles in total if fewer calls fail
than this:

| Depth of the call | STM32F103 at 72 MHz | STM32F103 at 8 MHz |
| --- | --- | --- |
| 1 function | 1 in 912 calls | 1 in 755 calls |
| 10 functions | 1 in 85 calls | 1 in 52 calls |
| 50 functions | 1 in 67 calls | 1 in 40 calls |

Hardware errors are usually much rarer than that. For example, if a program
reads a sensor 100 times per second, and one read fails every hour, then only 1
in 360,000 calls fails.

The [libexcept benchmarks](https://github.com/libhal/libexcept#performance)
explain how these times were measured.

### **When to Throw:** Errors, not regular events

- **Throw an exception for errors**, such as a device that doesn't respond.
- **Return a value for conditions that occur regularly.** For example, a
  function that checks a serial port for new data shouldn't throw an exception
  if there is none.
- **Plan for the time of a throw** if your program has to react to an error
  within a fixed time, such as in a control loop.

## 📋 **Rules:** Throwing in your own code

- **An exception must never leave a callback** that's called by an interrupt. It
  can't be caught, so it would terminate the program. The same applies to
  destructors.
- **Throw a type that describes the error**, not an `int`. Use one of the `hal`
  types, or derive your own type from `std::exception`:

    ```cpp
    struct door_blocked : public std::exception
    {
      char const* what() const noexcept override
      {
        return "door_blocked";
      }
    };
    ```

- **Return an error code to C libraries.** C code doesn't support exceptions, so
  an exception must not pass through it. `error_code()` returns a number for
  each type of exception:

    ```cpp
    int read_callback()
    {
      try {
        read_next_block();
        return 0;
      } catch (hal::exception const& p_error) {
        return static_cast<int>(p_error.error_code());
      }
    }
    ```

[busy]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal23device_or_resource_busyE
[error_api]: https://libhal.github.io/api/libhal/main/error.html
[exception]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal9exceptionE
[io_error]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal8io_errorE
[no_such_device]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal14no_such_deviceE
[not_supported]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal23operation_not_supportedE
[out_of_domain]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal22argument_out_of_domainE
[timed_out]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal9timed_outE
