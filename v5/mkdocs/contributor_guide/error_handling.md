# ‼️ Error Handling Guidelines

Wires come loose, devices break, and people make mistakes in their code. This
page explains what your driver or interface should do about it.

It's for people who write libhal code.
[Error Handling](../user_guide/error_handling.md) explains how to use exceptions
in an application.

## 🧭 Which one to choose

**The best error is one that can't happen. Only throw an exception if you can't
avoid it.**

Every error that you report is more work for the person who uses your code. They
have to know about it, decide what to do, and test it. So ask these questions
first, in this order:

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

The next three sections explain each answer.

## 🧱 Make it impossible

**Choose parameters that can't hold a bad value. Then there's nothing to check,
and nothing can go wrong when the program runs.**

The TCA9548A connects one I2C bus to eight others, which it calls ports 0 to 7.
This would be the obvious way to write its driver:

```cpp
// ❌ What should these do if p_port is 9?
void connect(hal::u8 p_port);
void disconnect(hal::u8 p_port);
```

The real driver has one function instead, which takes one bit for each port:

```cpp
// ✅ Every value is valid
void ports(std::bitset<8> p_ports);

mux.ports(0b0000'0100);  // Only port 2
```

There is no port 9 anymore. It's also faster, because it can change all of the
ports with a single message.

There are other ways to do this:

- **An `enum class`**, if there are only a few choices. For example, a
  `hal::pin_resistor` is `none`, `pull_up` or `pull_down`.
- **A type with limits**, if the value is an amount. A
  [`hal::spercent16`][spercent16] can only hold -100% to 100%.
- **A template parameter**, if the choice is known when the program is compiled.
  With `hal::stm32f1::pwm<hal::stm32f1::timer3::pb1>`, a pin that timer 3 can't
  use doesn't compile.
- **A [`hal::ref`][ref]** instead of a pointer, because it's never null.

## 🎚️ Clamp the value

**If the value is an amount, use the closest valid one. Never do that if the
value is a choice.**

Suppose that somebody asks a motor for 150% of its power. The closest valid
value is 100%, which still means "as fast as you can". That's what they wanted,
so clamping is fine.

Now suppose that you have two temperature sensors behind a TCA9548A. The one in
your fridge is on port 6, and the one in your freezer is on port 7. If somebody
asks for port 9 by mistake, the closest valid port is 7. The program would then
use the freezer's temperature without knowing it. Nothing would report an error,
and it could take hours to find out why the numbers are wrong.

The difference is that 100% is the closest the motor can get to what they asked
for, but port 7 is a completely different sensor.

## 🚨 Throw an exception

**If your code can't do its job, throw an exception. Never return a value that
looks real.**

```cpp
hal::nanokelvin my_sensor::driver_read()
{
  if (not wait_until_ready()) {
    // ❌ Looks like a new reading
    return m_last_temperature;
  }
  // ...
}
```

Imagine that this sensor controls a heater, and its wire breaks while the room
is cold. The driver keeps returning the same cold temperature, so the heater
never turns off. If the driver throws an exception instead, the application
knows that something is wrong, and can turn the heater off:

```cpp
  if (not wait_until_ready()) {
    // ✅ The application can react
    throw hal::timed_out(this);
  }
```

Always pass `this`, the address of your driver. An application can compare it to
the address of each of its drivers, to find out which one threw the exception.
In a function that isn't part of a class, pass `nullptr`.

## 🏷️ Choose the exception

**Throw the type that tells the caller what they can do about it.**

`catch` selects an exception by its type. So two problems should only have the
same type if you would solve them in the same way.

| Type | Throw it when | What the caller can do |
| --- | --- | --- |
| `no_such_device` | Nothing answers at that address, or the wrong device does | Try another address, or work without the device |
| `timed_out` | It took too long | Try again, or reset the device |
| `io_error` | The data was damaged on the way, such as when a checksum is wrong | Try again a few times. If that doesn't help, it's usually the hardware. |
| `broken_pipe` | The device answered, then refused the rest | Wait and try again, because it's often busy |
| `resource_unavailable_try_again` | Something outside of the program is using it, such as another controller on the bus | Try again later |
| `device_or_resource_busy` | Another part of the program is using it | Use a different one, or fix the program |
| `operation_not_supported` | The hardware can't do what the settings ask for | Choose other settings |
| `operation_not_permitted` | It isn't allowed right now. For example, a CAN bus turns itself off after too many errors. | Follow the function's docs, such as turning the bus on again |
| `message_size` | There's too much data for one message | Send it in smaller pieces |
| `not_connected` | There's no connection yet | Connect first |
| `argument_out_of_domain` | A parameter has a value that's never valid | Fix the program |
| `out_of_range` | An index is past the end | Fix the program |

They're all in the `hal` namespace, and the [API docs][error_api] explain each
one. Drivers only throw types that come from [`hal::exception`][exception], so
that an application can catch all of them at once.

If none of them fits, throw `hal::unknown`. Add a `TODO` comment that says when
it happens and what a better name would be, and open an issue in
[libhal](https://github.com/libhal/libhal/issues), so that we can add it.

## 🐛 Mistakes in the program

**Throw an exception for these too. A driver never ends the program by itself.**

Sometimes the only problem is that somebody wrote the wrong number, such as an
address that the device can't have. No `catch` can fix that, so it's tempting to
call `std::terminate()`, which ends the program right away.

But your driver doesn't know what it's part of. If it ends the program of a
robot arm, the arm may drop what it's holding. An exception gives the
application a chance to stop safely first. If nothing catches it, the program
still ends, so the mistake doesn't stay hidden.

Check values like these in the constructor if you can, so that the mistake shows
up as soon as the program starts:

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

Some mistakes can't be checked, or only with a lot of extra work. For example, a
function may not be safe to call from an interrupt. Write those down with `@pre`
in the doc comment, and have as few of them as you can.

## 🧹 Clean up first

**When an exception leaves your function, the driver and its hardware must still
work.**

The application may catch the exception and try again. That can't work if the
driver is stuck halfway, such as with an interrupt that's still on.

The best way is to let destructors do it, because they also run when an
exception is thrown. `std::lock_guard` unlocks its lock, and
[`hal::notifier::scope`][notifier] turns off the interrupt.

If there's no destructor for it, catch the exception, clean up, and throw it
again. The STM32F1's CAN driver has to stop the bus before it can change its
speed, so it always starts the bus again:

```cpp
// Stop the bus
enter_initialization(this);
try {
  configure_bit_timing(p_hertz * mp_units::si::hertz, loop_back);
} catch (...) {
  // Start the bus, then pass on the exception
  exit_initialization();
  throw;
}
exit_initialization();
```

## 🪤 Catch only what you can fix

**Let an exception pass through your driver, unless your driver knows how to
solve the problem.**

Most drivers don't need a single `catch`. If the I2C bus throws, the exception
goes through your driver to the application, which knows what the device is for.

Catch an exception when it's a normal part of how the device works. For example,
many devices don't answer for a moment after a reset, so the bus throws
`hal::no_such_device`. The driver knows that this is normal. `hal::probe()`
catches that exception for you, and returns `false` instead:

```cpp
reset();
for (int tries = 0; not hal::probe(*m_i2c, m_address); tries++) {
  if (tries == 10) {
    throw hal::timed_out(this);
  }
  hal::sleep_for(1ms);
}
```

When you do catch something:

- **Catch one type**, not `hal::exception` or `...`. Those also catch problems
  that you didn't think of. They're only fine if you always throw the exception
  again, as in the CAN driver.
- **Give up at some point.** A device that's broken will never answer.
- **Never ignore an exception.** An empty `catch` leaves the application with a
  device that doesn't work, and no way to find out.

## ⚡ Interrupts

**Never throw from an interrupt handler. Record what happened, and throw later
from a normal function.**

An interrupt can happen in the middle of any code. There's nothing above the
handler that could catch the exception, so it would end the program.

The STM32F1's ADC driver has this problem when it records samples and the
application is too slow to keep up. The interrupt handler only records that a
sample was lost, and wakes up the function that's waiting. That function then
throws:

```cpp
if (m_state == state::lost_sample) {
  throw hal::io_error(this);
}
```

## 📝 Document it

**List every exception that your function can throw with `@throws`, and say when
it happens.**

The compiler can't tell people what a function throws, so the documentation is
the only place where they can find out. Include the exceptions that pass through
your function, such as the ones from the I2C bus:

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

If you implement an interface, its documentation already lists what you may
throw. Follow it, so that an application works the same with every driver.

[error_api]: https://libhal.github.io/api/libhal/main/error.html
[exception]: https://libhal.github.io/api/libhal/main/error.html#_CPPv4N3hal9exceptionE
[notifier]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal8notifierE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[spercent16]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4N3hal10spercent16E
