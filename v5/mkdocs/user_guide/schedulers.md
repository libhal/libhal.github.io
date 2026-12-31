# 🧵 Schedulers: Running Several Threads

Many programs do several things at once. A robot controls its motors, reads its
sensors and saves data, all at the same time. A **scheduler** splits the time of
the processor between these jobs. This page explains how a scheduler works, when
you need one, and how to use FreeRTOS with libhal.

## 🔄 **Threads:** When one loop isn't enough

This loop controls a motor, and then saves data to an SD card:

```cpp
while (true) {
  control_motor();  // 🟦 Takes 8 ms
  save_data();      // 🟪 Takes 92 ms
}
```

The motor needs a correction every 20 ms, which is its **deadline**. The data
has to be saved once per second. But `control_motor()` only runs every 100 ms,
because it has to wait for `save_data()`. With a scheduler, each job has its own
**thread**, and the motor is controlled in time:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/schedulers-one-loop.svg"
</figure>

The loop misses the motor's deadline by 80 ms, and the motor thread meets it.

### **Splitting by Hand:** Why it gets difficult

Without a scheduler, you could split `save_data()` into parts, and call
`control_motor()` between them. It takes 8 ms, so each part may only take 12 ms:

```cpp
while (true) {
  control_motor();    // 🟦
  save_data_part1();  // 🟪 Each part takes up to 12 ms
  control_motor();    // 🟦
  save_data_part2();  // 🟪
  control_motor();    // 🟦
  save_data_part3();  // 🟪
  // ... and so on, up to save_data_part8()
}
```

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/schedulers-split-two-jobs.svg"
</figure>

This works for two jobs, because the motor is always controlled just before its
deadline. Now the robot also has to check its radio every 50 ms, which takes 2
ms. The parts are too long now, so you have to split `save_data()` again, into
ten parts:

```cpp
while (true) {
  control_motor();    // 🟦
  save_data_part1();  // 🟪 Each part takes up to 10 ms now
  check_radio();      // 🟧 Takes 2 ms
  control_motor();    // 🟦
  save_data_part2();  // 🟪
  control_motor();    // 🟦
  save_data_part3();  // 🟪
  check_radio();      // 🟧
  control_motor();    // 🟦
  save_data_part4();  // 🟪
  // ... and so on, up to save_data_part10()
}
```

With the radio, the motor is too late with eight parts, and in time with ten:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/schedulers-split-three-jobs.svg"
</figure>

Every new job makes this worse:

- You have to calculate the whole order again, and also whenever one of the
  times changes.
- Each part has to store how far it got, because its local variables are gone
  when it returns.
- Some operations can't be split, such as a long calculation in a library that
  you didn't write.

### **Scheduler:** Letting it split the work

You need a scheduler, or another form of concurrency, as soon as both of these
are true:

1. Your program has more than one thing to do by a deadline.
2. One operation can take longer than one of these deadlines.

With a scheduler, you write a separate loop for each job, which runs in its own
thread. The scheduler switches between the threads. It interrupts a long
operation when a more urgent one has to run, even if it's a calculation that
never waits.

In the picture above, saving the data takes longer with two threads, because the
motor thread uses some of the time. The processor doesn't get any faster. A
scheduler only decides which job it works on next.

??? question "Do I need a scheduler?"

    Many programs don't. One loop is enough if a whole round of it, with every
    job, is shorter than the shortest deadline.
    [Interrupts](../foundations/architecture.md#interrupts-responding-to-an-event)
    can also handle events while a loop does something else.

    A scheduler has a cost, which is listed in
    [Stack Size](#stack-size-how-much-memory-a-thread-needs), and threads that
    share something need [mutexes](#mutex-sharing-something-between-threads).

## ⚙️ **Context Switch:** How a scheduler works

The processor can only run one thread at a time. To switch to another one, the
scheduler saves the processor's [registers](../foundations/architecture.md#instructions-how-the-processor-runs-code),
which contain the calculation that the thread was working on. Then it loads the
registers that it saved for the other thread, which continues exactly where it
stopped. This is called a **context switch**. It takes a few microseconds.

Each thread also has its own [stack](../foundations/architecture.md#stack-memory-for-function-calls), so its
local variables stay in memory while other threads run.

The scheduler is a library, not a separate program. It gets a chance to switch
when a thread calls one of its functions, or when a timer interrupt happens.
This interrupt repeats at a fixed frequency, and each one is called a **tick**.
In FreeRTOS, there's usually one tick every millisecond.

### **Thread States:** Which threads can run

Every thread is in one of these states:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/schedulers-states.svg"
</figure>

A waiting thread doesn't use any processor time. When a libhal driver waits for
its hardware, or your thread calls `hal::sleep_for()`, the thread is in this
state, and the others can run.

### **Priority:** Which thread runs next

Each thread has a **priority**, which is a number. In FreeRTOS, a higher number
means a higher priority. The scheduler always runs the ready thread with the
highest priority. Threads with the same priority take turns, and switch at each
tick. This is called **round-robin scheduling**.

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/schedulers-switching.svg"
</figure>

1. The motor thread is done and sleeps, so the logger thread runs.
2. The motor thread's sleep ends. Its priority is higher, so it runs
   immediately, although the logger thread isn't done. This is called
   **preemption**.
3. The motor thread sleeps again, and the logger thread continues where it
   stopped.
4. The logger thread sleeps too. No other thread is ready, so the **idle
   thread** runs, which is part of the scheduler.
5. The motor thread's sleep ends.

Give the highest priority to the thread that has to react the fastest, not to
the one that seems the most important. A thread with a high priority must wait
regularly, because no thread with a lower priority can run until it does.

!!! example "Try it: the FreeRTOS Visualizer"

    See how FreeRTOS switches between two threads, one line of code at a time.
    The visualizer runs in your browser, so you don't need any hardware.

    [🎛️ Open the visualizer](../visualizations/freertos.html){ .md-button .md-button--primary target=_blank }

    Try these:

    1. Press **Step** a few times, and watch which thread runs.
    2. Press **Run**, then hold **SW1**. Task A sleeps for a shorter time, so
       its LED blinks faster.

## 🚀 **FreeRTOS:** Creating threads

FreeRTOS is a scheduler that's used on many microcontrollers. It calls its
threads **tasks**. `libhal-freertos` connects it to libhal, so that a driver
that waits lets the other tasks run.

This program has two tasks. One blinks an LED, and the other one prints a count:

```cpp
void blink(void*)
{
  auto led = resources::status_led();

  while (true) {
    led->level(not led->level());
    hal::sleep_for(500ms);
  }
}

void count_seconds(void*)
{
  for (hal::u32 seconds = 0; true; seconds++) {
    std::printf("%" PRIu32 " s\n", seconds);
    hal::sleep_for(1s);
  }
}

int main()
{
  std::set_terminate(terminate_handler);
  initialize_platform();

  static task_memory<1024> blink_memory;
  static task_memory<2048> count_memory;
  create_task(blink_memory, "blink", 1, blink);
  create_task(count_memory, "count", 1, count_seconds);

  vTaskStartScheduler();
}
```

- A task is a function with a loop that never ends. It must not return.
- The third parameter of `create_task()` is the priority, from 1 to 4. The idle
  task has priority 0.
- `task_memory` contains the stack of a task, and its size in bytes. It's
  `static`, because it must exist for as long as the task runs.
- `vTaskStartScheduler()` starts the scheduler. From here on, only the tasks and
  the interrupts run, and the function never returns.

`task_memory` and `create_task()` are small helpers around FreeRTOS's own
function, `xTaskCreateStatic()`. Add them to your program:

```cpp
#include <FreeRTOS.h>
#include <task.h>

template<std::size_t StackSize>
struct task_memory
{
  std::array<StackType_t, StackSize / sizeof(StackType_t)> stack{};
  StaticTask_t control{};
};

template<std::size_t StackSize>
void create_task(task_memory<StackSize>& p_memory,
                 char const* p_name,
                 UBaseType_t p_priority,
                 TaskFunction_t p_function)
{
  xTaskCreateStatic(p_function,
                    p_name,
                    p_memory.stack.size(),
                    nullptr,
                    p_priority,
                    p_memory.stack.data(),
                    &p_memory.control);
}
```

### **Setup:** Adding FreeRTOS to your application

These steps change the application from [Getting
Started](../getting_started.md), which is for an STM32F103C8.

**1.** In `conanfile.py`, add both libraries to `requirements()`:

```python
self.requires("freertos/11.3.3")
self.requires("libhal-freertos/[>=2.0.0-alpha.7 <3, include_prerelease]")
```

**2.** In `CMakeLists.txt`, find them, and add them to the libraries that your
application links:

```cmake
find_package(freertos REQUIRED CONFIG)
find_package(libhal-freertos REQUIRED)

target_link_libraries(blink_led PRIVATE
    freertos
    libhal::freertos
)
```

**3.** In `exception_allocation.cpp`, add `thread_local` to both variables. Each
task then has its own memory for exceptions, so two tasks can throw at the same
time:

```cpp
thread_local std::array<exception_slot, 2> exception_slots{};
thread_local std::uint32_t exception_slots_used = 0;
```

**4.** In `platforms/stm32f103c8.cpp`, replace the `systick_timer`, the
`wfi_waiter` and the call to `connect_stdio()` at the end of
`initialize_platform()` with this code:

```cpp
  // Interrupts that wake a task can't have a higher priority than this
  for (auto const irq : { hal::stm32f1::irq::usart1,
                          hal::stm32f1::irq::dma1_channel4,
                          hal::stm32f1::irq::dma1_channel5 }) {
    hal::cortex_m::interrupt_priority(
      irq, { .priority = configLIBRARY_MAX_SYSCALL_INTERRUPT_PRIORITY });
  }

  // FreeRTOS uses these two interrupts to switch between tasks
  hal::cortex_m::enable_interrupt(hal::cortex_m::irq::software_call,
                                  SVC_Handler);
  hal::cortex_m::enable_interrupt(hal::cortex_m::irq::pend_sv, PendSV_Handler);

  hal::freertos::install_waiter_provider();
  hal::freertos::connect_stdio(resources::console());
}
```

`install_waiter_provider()` makes `hal::sleep_for()` and every driver wait with
FreeRTOS. `connect_stdio()` lets several tasks use `std::printf()` without
mixing their lines.

If you use another driver with interrupts, add its interrupts to the list.

**5.** FreeRTOS calls four functions that your program has to define. Add them
at the end of the same file:

```cpp
// Starts the timer for the tick
extern "C" void vPortSetupTimerInterrupt()
{
  using namespace std::chrono_literals;

  static hal::cortex_m::systick_timer timer(
    hal::stm32f1::frequency(hal::stm32f1::peripheral::cpu));
  timer.schedule(1ms, hal::timer_mode::periodic);
  hal::cortex_m::enable_interrupt(hal::cortex_m::irq::systick, SysTick_Handler);
}

// Returns the memory for the idle task
extern "C" void vApplicationGetIdleTaskMemory(StaticTask_t** p_control,
                                              StackType_t** p_stack,
                                              configSTACK_DEPTH_TYPE* p_size)
{
  static StaticTask_t control;
  static std::array<StackType_t, 256> stack{};
  *p_control = &control;
  *p_stack = stack.data();
  *p_size = stack.size();
}

// A clock that measures how much time each task uses
extern "C" void _freertos_configure_high_resolution_timer()
{
}

extern "C" unsigned int _freertos_get_high_resolution_timer_count()
{
  return static_cast<unsigned int>(resources::clock()->uptime());
}
```

**6.** Replace the beginning of the same file, up to the last `import`, with
this code. It adds the headers, the module and the interrupt handlers of
FreeRTOS:

```cpp
module;

#include <FreeRTOS.h>
#include <task.h>

module resource_list;

import std;

import hal;
import hal.arm_mcu.stm32f1;
import hal.arm_mcu.cortex_m;
import hal.freertos;

extern "C" void SVC_Handler();
extern "C" void PendSV_Handler();
extern "C" void SysTick_Handler();
```

**7.** In `runtime.cpp`, stop the other tasks at the beginning of
`terminate_handler()`. Otherwise, they continue to run after an error in one of
them:

```cpp
#include <FreeRTOS.h>
#include <task.h>

void terminate_handler() noexcept
{
  vTaskSuspendAll();
  // ...
```

The [demos of libhal-freertos][demos] are complete applications.

## 📏 **Stack Size:** How much memory a thread needs

Each task needs its own stack, which has to be large enough for all of the
functions that the task calls. A stack that's too small
[overflows](../foundations/architecture.md#stack-memory-for-function-calls) and corrupts other variables.

To choose a size, start with a large stack, such as 2,048 bytes. Run the program
through everything that the task can do, including its errors. Then print how
much of the stack was never used:

```cpp
std::size_t const unused =
  uxTaskGetStackHighWaterMark(nullptr) * sizeof(StackType_t);
std::printf("Unused stack: %zu bytes\n", unused);
```

Reduce the size, but leave at least 200 bytes unused.

In the program above, `blink()` uses about 520 bytes, and `count_seconds()` uses
about 760 bytes. In both of them, 381 bytes are the task's **thread-local
variables**, of which every task has its own copy:

- The memory for exceptions, and the state of libexcept.
- The buffer in which `connect_stdio()` collects a line.
- The state of the C library, such as `errno`.

These are the costs of FreeRTOS on an STM32F103C8, which has 64 KiB of ROM and
20 KiB of RAM:

| Part | ROM | RAM |
| --- | --- | --- |
| Scheduler | 3,900 B | 300 B |
| Idle task | Included in the scheduler | 1,140 B |
| Each task | Its code | Its stack, and 116 B |

## 🔒 **Mutex:** Sharing something between threads

A thread can be interrupted at any time, even in the middle of a message. For
example, two threads write to the same serial port, and their messages mix:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/schedulers-mutex.svg"
</figure>

This is called a **race condition**, because the result depends on which thread
is faster. The program can work for hours before it fails, so these errors are
hard to find.

A **mutex** prevents this. A thread locks it before it uses the serial port, and
unlocks it afterwards. If another thread tries to lock it in the meantime, that
thread waits until the mutex is unlocked. The name is short for "mutual
exclusion".

`std::printf()` already locks a mutex for each line, because `connect_stdio()`
sets this up.

The same problem occurs with an [I2C](../hardware/i2c.md) bus. If a second task
uses the bus during a message, its driver throws `hal::device_or_resource_busy`.
With `hal::thread_safe_i2c`, the second task waits for its turn instead. Give
this object to your drivers in place of the bus:

```cpp
static hal::freertos::mutex bus_lock;
static hal::thread_safe_i2c shared_bus(i2c, bus_lock);

static hal::sensor::tmp102 thermometer(shared_bus);
static hal::sensor::icm20948 imu(shared_bus);
```

One task can now use `thermometer` while another one uses `imu`. If two tasks
use the same driver, they need a mutex around the driver too.

For your own variables, lock the mutex with `std::lock_guard`, which unlocks it
at the end of the scope. It requires `#include <mutex>`:

```cpp
struct position
{
  hal::i64 x;
  hal::i64 y;
};

hal::freertos::mutex position_lock;
position robot_position{};

void move_to(position p_position)
{
  std::lock_guard const lock(position_lock);
  robot_position = p_position;
}
```

Without the mutex, another task could read the new `x` with the old `y`. Every
task that reads or writes the variable has to lock the same mutex.

Lock a mutex for as short a time as possible, and never use one in an interrupt.
An interrupt can't wait. To wake a thread from an interrupt, use a
[`hal::notifier`](waiting.md).

??? question "Priority inheritance: What if a low-priority thread has the mutex?"

    A thread with a high priority has to wait until the low one unlocks it. This
    usually takes a short time. But a third thread, with a medium priority, can
    interrupt the low one. It doesn't even use the mutex, but now the high
    thread has to wait for it too. This is called **priority inversion**:

    <figure style="width: 100%; max-width: 560px">
    --8<-- "assets/schedulers-inheritance.svg"
    </figure>

    Some RTOSes, such as FreeRTOS, solve this with **priority inheritance**.
    While the high thread waits, the thread that has the mutex gets the high
    priority too. The medium thread can't interrupt it anymore, so it unlocks
    the mutex sooner.

    FreeRTOS does this for its mutexes, but not for its binary semaphores.
    `hal::freertos::mutex` uses a FreeRTOS mutex, so you don't have to do
    anything. The high thread still waits for the low one, so keep the mutex
    locked for as short a time as possible.

    **This happened on Mars.** In 1997, the Mars Pathfinder lander brought the
    rover Sojourner to Mars. A few days later, the lander's computer started to
    reset itself. A low-priority thread, which collected weather data, had a
    mutex that a high-priority thread needed. Threads with a medium priority
    kept it from unlocking the mutex. Another thread noticed that the
    high-priority thread wasn't done in time, and reset the computer.

    Its RTOS, VxWorks, supports priority inheritance, but it was turned off for
    this mutex. The engineers turned it on with an update that they sent to
    Mars, and the resets stopped. The leader of the software team describes it
    in [What really happened on Mars][mars].

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The program crashes at random, or variables change by themselves"

    A stack is probably too small. Double the size of every stack. If this
    solves the problem, measure the sizes as shown in [Stack
    Size](#stack-size-how-much-memory-a-thread-needs).

??? failure "One task never runs"

    Another task with a higher priority never waits. Add a `hal::sleep_for()` to
    its loop, or give both tasks the same priority.

??? failure "The program stops before the scheduler starts"

    A driver tried to wait. With FreeRTOS, nothing can wait until the scheduler
    runs, so the program ends with `std::terminate()`. Create the driver inside
    a task instead. For example, the driver of an ICM-20948 waits in its
    constructor for the sensor to answer.

??? failure "The program stops when a certain interrupt happens"

    Its priority is probably too high for FreeRTOS. Add the interrupt to the
    list in step 4 of the [setup](#setup-adding-freertos-to-your-application).

??? failure "Two tasks wait for each other forever"

    This is called a **deadlock**. Each task has locked a mutex that the other
    one needs. Lock the mutexes in the same order in every task, or only lock
    one at a time.

[demos]: https://github.com/libhal/libhal-freertos/tree/main/v2/demos
[mars]: https://www.cs.unc.edu/~anderson/teach/comp790/papers/mars_pathfinder_long_version.html
