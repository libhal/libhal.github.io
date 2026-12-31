# ⏳ How Waiting Works

Reading a temperature from a TMP102 takes about 15 ms, and almost all of that
time is spent waiting for the sensor. Sending data and reading a voltage involve
waiting too.

What should the processor do in the meantime? In libhal, **your application
decides, once**, and every driver follows that choice. This page explains:

- the ways to wait, and how to choose one
- how to wait for something in your own code, such as a button press
- how to write a driver that waits

## 🧭 The ways to wait

These are three ways to wait for a TMP102 to finish its measurement:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/ways-to-wait.svg"
</figure>

- **Busy wait:** the processor checks over and over until the sensor is done.
  This works everywhere, but it uses full power, and nothing else gets done.
- **Sleep:** the processor stops until an interrupt wakes it up. This saves
  power, which matters for anything that runs on a battery.
- **Run another thread:** a [scheduler](schedulers.md), such as FreeRTOS, lets
  another part of your program use the time.

The TMP102 driver can't know which one is best for you. A sensor on a battery
should sleep, but a robot has other work to do. So a driver only says **what**
it's waiting for, and your application decides **how**:

| A driver waits for | It uses |
| --- | --- |
| An amount of time | [`hal::sleep_for()`][sleep_for] |
| An event, such as an interrupt | A [`hal::notifier`][notifier] |

The object that does the waiting is called a **waiter**. Both of these use the
one that your application has chosen.

## ⚙️ Choose how your application waits

Install a waiter at the start of your program, before anything has to wait.

=== "Without a scheduler"

    [`hal::cortex_m::wfi_waiter`][wfi_waiter] puts the processor to sleep. It
    needs a timer to wake it up again, and a clock to know how much time has
    passed. It installs itself when you create it:

    ```cpp
    static hal::cortex_m::systick_timer timer(cpu_frequency);
    static hal::cortex_m::dwt_counter wait_clock(cpu_frequency);
    static hal::cortex_m::wfi_waiter waiter(timer, wait_clock);
    ```

    Don't use `wait_clock` in an interrupt. If an interrupt needs a clock,
    create another one for it.

    The application from [Getting Started](../getting_started.md) already does
    this, in the file for your platform in `platforms/`.

=== "With FreeRTOS"

    `libhal-freertos` has a waiter that lets other tasks run (a task is
    FreeRTOS's name for a thread). Install it before you start the scheduler:

    ```cpp
    hal::freertos::install_waiter_provider();
    // Create your tasks here
    vTaskStartScheduler();
    ```

    Each task gets a waiter of its own, so when one task waits, the others
    continue.
    [Schedulers](schedulers.md#setup-adding-freertos-to-your-application) shows
    the complete setup.

After this, use `hal::sleep_for()` to wait for an amount of time:

```cpp
hal::sleep_for(500ms);
```

It never waits for less time than you ask for, but it can take a little longer.

??? failure "The program stops when something waits"

    There may be no waiter yet. The first wait then ends the program with
    `std::terminate()`, because there's nothing to wait with. Install the waiter
    before you create your drivers, because some of them wait as soon as they're
    created.

    With FreeRTOS, nothing can wait until the scheduler is running. If a driver
    waits when it's created, create it inside a task.

## 🔔 Wait for an event

You can't know how long it will take until someone presses a button, so
`hal::sleep_for()` doesn't fit. What you want is to sleep until the button's
interrupt happens. That's what a `hal::notifier` is for. It connects two parts
of your program:

- **The code that waits** goes to sleep on the notifier.
- **The interrupt** calls `notify()`, which wakes that code up.

??? question "What exactly goes to sleep?"

    It isn't one function that sleeps, but a whole **thread of execution**.
    That's C++'s name for a function that's running, together with everything
    that called it, back to where it all started.

    - **With a scheduler,** that's one thread or task, and the others continue.
    - **Without one,** your program only has a single thread of execution, which
      starts in `main()`. So everything sleeps except for interrupts.

First, write a callback for the interrupt. It records what happened, then
notifies. `happened` is a `std::atomic`, because the interrupt changes it while
the rest of your program is using it:

```cpp
class button_press final : public hal::edge_triggered_callback
{
public:
  void callback(bool) noexcept override
  {
    happened = true;
    notifier.notify();
  }

  std::atomic<bool> happened = false;
  hal::notifier notifier;
};
```

Then write the function that waits. It returns `false` if nobody presses the
button in time:

```cpp
bool wait_for_press(hal::edge_triggered_interrupt& p_button,
                    hal::time_duration p_time_limit)
{
  button_press press;

  // From here on, notify() wakes up this code
  hal::notifier::scope waiting(press.notifier, hal::notifier::no_disarm{});
  // Turn on the button's interrupt
  auto const subscription = p_button.on_trigger(press);

  // Wait until the button is pressed, or the time is up
  return waiting.wait_for(p_time_limit,
                          [&press]() { return press.happened.load(); });
}
```

Now the rest of your application can ignore all of this:

```cpp
if (wait_for_press(button, 10s)) {
  open_door();
}
```

The processor sleeps until the button is pressed, or other threads run if you
use a scheduler. The code is the same either way.

### Why it's written this way

- **The `scope` comes before the interrupt is turned on.** The
  [`hal::notifier::scope`][scope] is what connects the notifier to the code
  that's waiting. Until it exists, `notify()` does nothing.
- **The wait has a condition.** A notification doesn't prove that the button was
  pressed, because it can be a leftover one. So `wait_for()` calls the lambda
  after each notification, and keeps waiting if it returns `false`.
- **The callback sets `happened` first, then notifies.** `wait_for()` only
  checks the condition again after a notification. Without one, it would wait
  until the time is up.
- **There's a time limit.** Without one, a broken wire would stop your program
  forever. `wait_for()` returns `false` when the time is up. The limit covers
  the whole wait, however many notifications arrive.
- **The interrupt is turned off at the end.** `subscription` does that when the
  function returns, so the `scope` doesn't have to. `no_disarm` says so. In a
  driver, the `scope` usually does it, as the next section shows.

??? question "What if several steps share one time limit?"

    Calculate the deadline once, and wait until then in each step:

    ```cpp
    auto const deadline = waiting.now() + 10s;
    while (not first_press.happened) {
      if (not waiting.wait_until(deadline)) {
        return false;
      }
    }
    // The next step uses the same deadline
    ```

    `wait_until()` has no condition, so it returns after any notification.
    That's why it's in a loop.

??? question "What if I want to wait forever?"

    Use `wait()`. It has no condition either, so it also needs a loop:

    ```cpp
    while (not press.happened) {
      waiting.wait();
    }
    ```

## 🛠️ Write a driver that waits

For an amount of time, call `hal::sleep_for()`.
[Writing a Driver](../contributor_guide/writing_a_driver.md) does this for the
TMP102.

Your microcontroller has hardware built in for jobs such as SPI, called its
**peripherals**. A driver for a peripheral usually waits for an interrupt, in
the same way as the button. This is what happens when an SPI driver sends data
with the SPI hardware:

```mermaid
%%{init: {"sequence": {"messageAlign": "left"}, "themeVariables": {"signalColor": "#808080"}}}%%
sequenceDiagram
  participant D as SPI driver
  participant W as Waiter
  participant P as SPI hardware
  D->>P: Start the transfer
  D->>W: Wait
  Note over W: Sleeps, or runs<br/>another thread
  P->>W: Interrupt calls<br/>notify()
  W->>D: Wake up
  D->>P: Is the transfer done?
  P-->>D: Yes
```

The code that started the transfer stays asleep until the waiter wakes it. The
interrupt handler is part of the driver too, but it runs on its own and notifies
the waiter directly.

After waking up, the driver reads the hardware's registers to check that all of
the data was sent. As with the button, a notification doesn't prove it. If the
transfer isn't done, the driver goes back to waiting.

In code:

```cpp
void my_spi::driver_transfer(/* ... */)
{
  // Runs disable_interrupt() when this object is destroyed
  hal::notifier::scope operation(m_notifier, [this]() noexcept {
    disable_interrupt();
  });

  enable_interrupt();
  start_transfer();

  if (not operation.wait_for(10ms, [this]() { return is_finished(); })) {
    throw hal::timed_out(this);
  }
}

void my_spi::interrupt_handler()
{
  clear_flag();
  m_notifier.notify();
}
```

There are two differences from the button:

- **The notifier belongs to the driver.** `m_notifier` is a member of the class,
  because the interrupt handler needs to reach it. Use one notifier for each
  thing that your driver can wait for.
- **The `scope` turns the interrupt off.** You give it a function that disarms
  the operation, which means stopping the hardware from notifying. It runs when
  the function returns, and also when it throws an exception, so the interrupt
  is never left on by accident.

[Driver Guidelines](../contributor_guide/driver_guidelines.md#when-you-have-to-wait)
has the rules for drivers, including how to choose a time limit.

## 🚫 What to avoid

- **Waiting inside an interrupt.** This stops everything else, and what you're
  waiting for may never happen. Depending on the waiter, your program ends or
  gets stuck. Call `notify()` in the interrupt instead, and wait outside of it.
- **Two threads waiting on one notifier.** A notifier can only wake one. If a
  second one starts to wait, the program ends with `std::terminate()`. When
  threads share a driver, a lock makes them take turns.
- **Busy waiting.** The one good reason for it is a wait of a few microseconds,
  which is too short to be worth sleeping for. Use
  [`hal::busy_wait_without_yielding_for()`][busy_wait] for that.

## 🧩 Write your own waiter

If your platform or scheduler has no waiter yet, write a class that inherits
from [`hal::waiter`][waiter], and implement these private functions:

- **`void driver_wait()`**: wait for a notification, with no time limit, and
  discard it. If one was kept, return immediately.
- **`bool driver_wait_until(time_point p_deadline)`**: wait for a notification,
  but not longer than until the deadline. Return `true` for a notification, and
  `false` if the time is up. If a notification was kept, discard it and return
  `true`, even if the deadline has passed.
- **`void driver_sleep_for(time_duration p_duration)`**: wait for the whole
  duration. A notification doesn't end the sleep. Keep it for the next wait.
- **`time_point driver_now()`**: return the current time of the waiter's clock,
  which must never go backwards.
- **`void driver_notify() noexcept`**: end the wait. If nothing is waiting, keep
  one notification for the next wait. Interrupts can call this at any time, even
  just before a wait starts, and the wait must still end.
- **`void driver_clear() noexcept`**: discard the notification that was kept, if
  there is one.

Always round durations up, so that a wait never ends too early.

Then install your waiter with
[`hal::set_waiter_provider()`][set_waiter_provider]. It takes a function that
returns the waiter of the thread that calls it:

```cpp
hal::set_waiter_provider([]() -> hal::waiter& {
  static my_waiter waiter;
  return waiter;
});
```

This example only has one waiter, so it's for a program without a scheduler.
With a scheduler, return a different waiter for each thread.

The source code of [`hal::cortex_m::wfi_waiter`][wfi_source] and the
[FreeRTOS waiter][freertos_source] are good examples. Both are short.

[busy_wait]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal30busy_wait_without_yielding_forER12steady_clock13time_duration
[freertos_source]: https://github.com/libhal/libhal-freertos/blob/main/v2/modules/hal.freertos.cppm
[notifier]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal8notifierE
[scope]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4I0EN3hal8notifier5scopeE
[set_waiter_provider]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal19set_waiter_providerE15waiter_provider
[sleep_for]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal9sleep_forE13time_duration
[waiter]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal6waiterE
[wfi_source]: https://github.com/libhal/libhal-arm-mcu/blob/main/v2/modules/cortex_m/waiter.cppm
[wfi_waiter]: https://libhal.github.io/api/libhal-arm-mcu/main/cortex_m/waiter.html#_CPPv4N3hal8cortex_m10wfi_waiterE
