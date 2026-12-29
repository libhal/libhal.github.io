# ‼️ Error Handling Guidelines

Drivers have to handle hardware failures, such as loose wires, and incorrect use
of their APIs. This page explains how your driver or interface should respond to
these errors.

It's written for contributors to libhal. To learn how to use exceptions in an
application, see [Error Handling](../user_guide/error_handling.md).

## 🧭 Choosing a response

**Prevent errors where possible, and only throw an exception if the error can't
be prevented.**

Every error that an API reports has to be handled and tested by the code that
uses it. Before you report an error, answer these questions in order:

```mermaid
flowchart TD
  A{"Can the types make<br/>it impossible?"}
  B["Change the parameters"]
  C{"Is the closest valid value<br/>still what the caller wants?"}
  D["Clamp the value"]
  E["Throw an exception"]
  A -->|Yes| B
  A -->|No| C
  C -->|Yes| D
  C -->|No| E
```

The following three sections describe each option.

## 🧱 Make it impossible

**Choose parameter types that can't represent an invalid value. The function
then doesn't need to check its parameters, and can't fail because of them.**

For example, the TCA9548A connects one I2C bus to eight others, which are called
ports 0 to 7. **It can connect any number of these ports at the same time.** To
select them, the driver sends a single byte, in which each bit stands for one
port.

A simple API has one function that connects a port, and another one that
disconnects it:

```cpp
// ❌ What should these do if p_port is 9?
void connect(hal::u8 p_port);
void disconnect(hal::u8 p_port);
```

This API has two problems:

- **It allows invalid values.** There is no port 9, but a `hal::u8` can be 9, so
  the driver has to check the value and report an error.
- **It hides what the device can do.** To connect ports 2 and 5, an application
  has to call `connect()` twice, and each call sends a byte. The device could
  connect both with one byte.

The device uses one bit for each port, so the API can do the same:

```cpp
// ✅ Every value is valid
void ports(std::bitset<8> p_ports);

mux.ports(0b0010'0100);  // Connect ports 2 and 5, and disconnect the others
```

A `std::bitset<8>` has exactly one bit for each port, so it can't represent a
port 9. This function also changes all of the ports with a single byte.

Before you design an API, read in the datasheet how the device represents its
settings. A type that matches it often has no invalid values.

Other types that prevent errors are:

- **An `enum class`**, if there is a small number of choices. For example, a
  `hal::pin_resistor` is `none`, `pull_up` or `pull_down`.
- **A type with a limited range**, if the value is an amount. A
  [`hal::spercent16`][spercent16] can only represent -100% to 100%.
- **A template parameter**, if the choice is known at compile time. For example,
  `hal::stm32f1::pwm<hal::stm32f1::timer3::pb1>` doesn't compile with a pin that
  timer 3 doesn't support.
- **A [`hal::ref`][ref]** instead of a pointer, because it's never null.

## 🎚️ Clamp the value

**If the value is an amount, use the closest valid value. Never do this if the
value selects something.**

For example, if an application requests 150% of a motor's power, the closest
valid value is 100%. This is still the maximum power, which is what the
application intended, so the value can be clamped.

In contrast, consider two temperature sensors that are connected to a TCA9548A.
The sensor of a refrigerator is on port 6, and the sensor of a freezer is on
port 7. If the application requests port 9 by mistake, the closest valid port is
7. The application would then use the temperature of the freezer without any
indication of an error, which is difficult to debug.

The difference is that 100% is the closest that the motor can get to the
requested value, but port 7 is a completely different sensor.

## 🚨 Throw an exception

**If a function can't perform its task, throw an exception. Never return a value
that appears to be valid.**

```cpp
hal::nanokelvin my_sensor::driver_read()
{
  if (not wait_until_ready()) {
    // ❌ The caller can't distinguish this from a new reading
    return m_last_temperature;
  }
  // ...
}
```

For example, if this sensor controls a heater and its wire breaks while the room
is cold, the driver continues to return the same low temperature, and the heater
never turns off. If the driver throws an exception instead, the application can
detect the error and turn off the heater:

```cpp
  if (not wait_until_ready()) {
    // ✅ The application can handle the error
    throw hal::timed_out(this);
  }
```

Always pass `this`, which is the address of your driver. An application can
compare it to the addresses of its drivers to determine which one threw the
exception. In a function that isn't a member of a class, pass `nullptr`.

**Don't throw for conditions that occur regularly.** For example, a function
that checks for new data should return `std::nullopt` if there is none. A throw
takes many CPU cycles, while each call that succeeds saves only a few. With
exceptions, a program therefore needs fewer cycles in total [so long as errors
are
rare](../user_guide/error_handling.md#performance-why-libhal-uses-exceptions).

## 🏷️ Choose the exception

**Choose the type by how the caller can handle the error.**

A `catch` block selects exceptions by their type, so two errors should only have
the same type if they're handled in the same way.

| Type | Throw it when | What the caller can do |
| --- | --- | --- |
| `no_such_device` | No device responds at the address, or the device is the wrong one | Try another address, or work without the device |
| `timed_out` | The operation took too long | Try again, or reset the device |
| `io_error` | The data was corrupted during the transfer, for example if a checksum is incorrect | Try again a few times. If the error persists, it's usually caused by the hardware. |
| `broken_pipe` | The device responded, and then rejected the rest | Wait and try again, because the device is often busy |
| `resource_unavailable_try_again` | The resource is in use by something outside of the program, such as another controller on the bus | Try again later |
| `device_or_resource_busy` | The resource is in use by another part of the program | Use a different resource, or correct the program |
| `operation_not_supported` | The hardware doesn't support the requested settings | Use different settings, or adjust the settings at runtime |
| `operation_not_permitted` | The operation isn't allowed in the current state. For example, a CAN device disconnects itself from the bus after too many errors. | Follow the documentation of the function, for example by calling `bus_on()` |
| `message_size` | The data is too large for one message | Divide the data into smaller messages |
| `not_connected` | There is no connection | Establish the connection first |
| `argument_out_of_domain` | A parameter has a value that's never valid | Correct the program |
| `out_of_range` | An index is past the end | Correct the program |

All of these types are in the `hal` namespace, and are described in the [API
docs][error_api]. Drivers only throw types that are derived from
[`hal::exception`][exception], so that an application can catch all of them with
a single `catch` block.

If none of these types describes the error, throw `hal::unknown`. Add a `TODO`
comment that describes the error and suggests a name for a new type, and open an
issue in [libhal](https://github.com/libhal/libhal/issues) to request it.

## 🐛 Programming errors

**Throw an exception for programming errors too. A driver must never terminate
the program.**

Some errors are caused by incorrect code, such as an address that the device
doesn't support. A `catch` block can't correct this type of error, so calling
`std::terminate()` may seem appropriate.

However, a driver has no information about the application that uses it. For
example, if a driver terminates the program of a robot arm, the arm may drop the
object that it's holding. An exception allows the application to stop safely
first. If the exception isn't caught, the program still terminates, so the error
isn't hidden.

If possible, check these values in the constructor, so that the error is
detected as soon as the program starts:

```cpp
my_mux::my_mux(hal::ref<hal::i2c> p_i2c, hal::byte p_address)
  : m_i2c(p_i2c)
  , m_address(p_address)
{
  // The address pins only allow 0x70 to 0x77
  if ((p_address < 0x70) or (p_address > 0x77)) {
    throw hal::argument_out_of_domain(this);
  }
}
```

Some programming errors can't be detected, or only at a high cost. For example,
some functions aren't safe to call from an interrupt. Document these
preconditions with `@pre` in the doc comment, and keep their number as low as
possible.

## 🧹 Clean up first

**After a function throws an exception, the driver and its hardware must still
be usable.**

For example, consider a serial driver with an interrupt that copies each
received byte to the caller's buffer. If the data doesn't arrive in time, the
driver throws `hal::timed_out`. If it doesn't disable the interrupt first, the
next byte is still copied to that buffer, which may no longer exist.

**Perform the cleanup in a destructor when possible**, because destructors also
run when an exception is thrown:

- **`std::lock_guard`** unlocks its lock.
- **[`hal::notifier::scope`][notifier]** takes a function in its constructor,
  and calls it when the operation ends, with or without an exception. In this
  function, turn off everything that the operation turned on, such as an
  interrupt:

    ```cpp
    hal::notifier::scope operation(m_notifier, []() noexcept {
      disable_receive_interrupt();
    });
    ```

If there is no suitable destructor, catch the exception, clean up, and rethrow
the exception. For example, the CAN peripheral of the STM32F1 has to be in
initialization mode while the driver changes its baud rate. The peripheral can't
send or receive messages in this mode, so the driver always has to leave it,
even if the new baud rate isn't possible:

```cpp
// The CAN peripheral stops sending and receiving
enter_initialization(this);
try {
  // Throws an exception if the baud rate isn't possible
  configure_bit_timing(p_hertz * mp_units::si::hertz, loop_back);
} catch (...) {
  // Let the peripheral send and receive again, then pass on the exception
  exit_initialization();
  throw;
}
exit_initialization();
```

## 🪤 Catching exceptions in a driver

**Only catch an exception if your driver can handle the error.**

Most drivers don't need any `catch` blocks. If the I2C bus throws an exception,
it passes through the driver to the application, which determines how to handle
it.

A driver should catch an exception if it's part of the normal operation of the
device. For example, many devices don't respond for a short time after a reset,
so the bus throws `hal::no_such_device`. `hal::probe()` catches this exception,
and returns `false` instead:

```cpp
reset();
for (int tries = 0; not hal::probe(*m_i2c, m_address); tries++) {
  if (tries == 10) {
    throw hal::timed_out(this);
  }
  hal::sleep_for(1ms);
}
```

If your driver catches exceptions, follow these rules:

- **Catch a specific type**, not `hal::exception` or `...`, because these also
  catch unexpected errors. They're only acceptable if the exception is always
  rethrown, as in the CAN driver.
- **Limit the number of attempts.** A device that's broken never responds.
- **Never silence an exception.** An empty `catch` block hides the error, so the
  application can't detect that the device doesn't work. If the driver can't
  recover, let the exception pass through to the application.

## ⚡ Interrupts

**Never throw from an interrupt handler. Store the error, and throw the
exception from a normal function.**

An interrupt can occur at any point in the program. No code above the interrupt
handler can catch the exception, so it would terminate the program.

For example, the ADC driver of the STM32F1 loses samples if the application
doesn't process them fast enough. Its interrupt handler only stores this error,
and wakes the function that's waiting for the samples, which then throws the
exception:

```cpp
if (m_state == state::lost_sample) {
  throw hal::io_error(this);
}
```

## 📝 Document it

**List every exception that a function can throw with `@throws`, and describe
its cause.**

The declaration of a function doesn't contain the exceptions that it throws, so
the documentation is the only source of this information. Include the exceptions
that pass through your function, such as the ones from the I2C bus:

```cpp
/**
 * @brief Connect or disconnect the ports
 *
 * @param p_ports - bit N is port N. A 1 connects it.
 * @throws hal::no_such_device - if the mux doesn't answer
 * @throws hal::broken_pipe - if the mux refuses the new value
 * @throws hal::io_error - on an I2C bus error
 * @throws hal::timed_out - if the message doesn't finish in time
 * @throws hal::resource_unavailable_try_again - if another
 * controller is using the bus
 * @throws hal::device_or_resource_busy - if another thread is
 * using the bus
 */
void ports(std::bitset<8> p_ports);
```

If your driver implements an interface, the documentation of the interface lists
the exceptions that it's allowed to throw. Follow this list, so that
applications work the same way with every driver.

[error_api]: https://libhal.github.io/api/libhal/main/error.html
[exception]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal9exceptionE
[notifier]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal8notifierE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[spercent16]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4N3hal10spercent16E
