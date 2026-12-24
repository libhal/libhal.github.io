# 🪤 Error Handling

Sooner or later, a wire comes loose, a chip loses power, or a device stops
answering. When that happens, libhal throws an **exception**. This page explains
what your application can do about it.

[Error Handling Guidelines](../contributor_guide/error_handling.md) is the page
for people who write drivers.

## 🎣 **Try and Catch:** Catching an error

Suppose that a room has two temperature sensors, in case one of them breaks.
This function uses the second one if the first doesn't answer:

```cpp
hal::nanokelvin read_room(hal::temperature_sensor& p_main,
                          hal::temperature_sensor& p_backup)
{
  try {
    return p_main.read();
  } catch (hal::no_such_device const&) {
    return p_backup.read();
  }
}
```

- **`try`** marks the code that may fail.
- **`catch`** runs if that code throws the type that it names. Here, that's
  [`hal::no_such_device`][no_such_device], which means that nothing answered.

If nothing goes wrong, the `catch` part is skipped.

## 🧗 **Unwinding:** What happens when something throws

An exception doesn't go back to the line that caused it. It leaves one function
after another, until it finds a `catch` with the right type. This is called
**unwinding**:

```mermaid
%%{init: {"sequence": {"messageAlign": "left"}, "themeVariables": {"signalColor": "#808080"}}}%%
sequenceDiagram
  participant A as Your code
  participant S as Sensor driver
  participant B as I2C driver
  A->>S: read()
  S->>B: transaction()
  Note over B: Nothing answers
  B-->>S: Throws
  Note over S: No catch here
  S-->>A: Passes through
  Note over A: catch runs
```

The rest of `transaction()` and `read()` never runs. Objects that were created
in them are destroyed on the way, so a lock is unlocked, for example.

If no function has a `catch` for it, your program ends. See [Terminate
Handler](#terminate-handler-when-nothing-catches-it).

## 🏷️ **Exception Types:** What they mean

The type of an exception tells you what kind of problem it is. These are the
ones that you're most likely to see:

| Type | What happened | What you can do |
| --- | --- | --- |
| [`hal::no_such_device`][no_such_device] | Nothing answered | Check the power, the wiring and the address |
| [`hal::timed_out`][timed_out] | It took too long | Try again, or reset the device |
| [`hal::io_error`][io_error] | The data was damaged on the way | Try again. If it keeps happening, look for loose or long wires. |
| [`hal::device_or_resource_busy`][busy] | Two parts of your program use the same thing, such as a pin | Fix your program |
| [`hal::operation_not_supported`][not_supported] | The hardware can't do what you asked for | Choose other settings |
| [`hal::argument_out_of_domain`][out_of_domain] | You passed a value that's never valid | Fix your program |

The [API docs][error_api] have the full list. A function's own documentation
lists what it can throw, and when.

Every one of them is also a [`hal::exception`][exception]. Catch that if you
would do the same thing for every problem:

```cpp
try {
  heater.level(sensor.read() < target);
} catch (hal::exception const&) {
  // Whatever went wrong, off is safe
  heater.level(false);
}
```

## 📍 **Recovery:** Where to catch

**Catch an exception where you know what to do about it. Everywhere else, let it
pass.**

It's tempting to put a `try` around every call. That makes your program larger
and harder to read, and most of those places can't do anything useful:

```cpp
// ❌ Now nobody knows that the temperature is wrong
try {
  temperature = sensor.read();
} catch (hal::exception const&) {
}
update_display(temperature);
```

Ask what your application should do instead. A thermostat can turn off the
heater. A robot can stop its motors. That code is usually in one place, close to
the top of your program, and one `try` around the main loop is often enough.

### **Retries:** Trying again

Some problems go away by themselves. Try a few times, and then give up, because
a broken wire stays broken:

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
  // The last try. If this one fails too, the caller finds out.
  return p_sensor.read();
}
```

### **Instance:** Finding out which device failed

The simplest way is to give each device its own `try`, as in the first example.

`instance()` returns the address of the object that threw the exception. You can
compare it to the address of your own objects:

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

That object isn't always the one that you called. If a sensor doesn't answer on
an I2C bus, it's the bus that notices, so `instance()` is the bus. For that
case, `hal::no_such_device` has an `address`, which is the sensor's address on
the bus.

!!! warning "Only compare the address"

    Don't use it to call functions. The object may not exist anymore.

### **Error Names:** Printing the error

`what()` returns the name of the exception, which helps when you're looking for
a problem:

```cpp
} catch (hal::exception const& p_error) {
  std::printf("%s\n", p_error.what());  // hal::timed_out
}
```

## 💥 **Terminate Handler:** When nothing catches it

If nothing catches an exception, C++ calls your **terminate handler**, and your
program ends. In a new application, that's `terminate_handler()` in
`runtime.cpp`. It blinks the status LED, so that you can see that something is
wrong.

You can change what it does. Think about what your hardware should do when the
program stops:

- **Make it safe first.** Turn off motors, heaters, and anything else that could
  hurt someone or break.
- **Then stop or start again.** A handler can wait forever, or restart the
  processor with `hal::cortex_m::reset()`. A device that nobody can reach should
  probably restart.

The handler must never return, and it shouldn't use anything that can fail. The
problem that ended your program may still be there.

## ⏱️ **Performance:** What exceptions cost

If nothing goes wrong, an exception costs no time at all. Your code doesn't have
to check for an error after each call, so it's often a little faster than code
that does.

When something does go wrong, it takes longer. For example, on an STM32F103 at
72 MHz, it takes about 60 microseconds to throw an exception and catch it four
functions up. Each extra function adds to that. The [libexcept
benchmarks](https://github.com/libhal/libexcept#performance) have all of the
numbers.

So use them for problems, not for things that happen all the time. If a function
often has nothing to return, such as a serial port with no new data, it
shouldn't throw for that.

## 📋 **Rules:** Throwing in your own code

- **Never let an exception leave a callback** that an interrupt calls. Nothing
  could catch it, so your program would end. The same is true for destructors.
- **Throw a type that says what's wrong**, not an `int`. You can use the `hal`
  types, or make your own from `std::exception`:

    ```cpp
    struct door_blocked : public std::exception
    {
      char const* what() const noexcept override
      {
        return "door_blocked";
      }
    };
    ```

- **Return an error code to C libraries.** They don't know about exceptions, so
  one must not pass through their code. `error_code()` gives you a number for
  each type:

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
