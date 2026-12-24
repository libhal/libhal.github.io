# 🔗 Interfaces of libhal

An interface says what a kind of hardware can do, and a driver does it.
[Fundamentals](fundamentals.md) explains how they work together. This page helps
you find the interface you need.

Each name links to its API docs, which describe every function. Some interfaces
don't have a driver yet. The [API docs](https://libhal.github.io/api/) of each
library list the drivers it has.

## 🔘 Pins

A pin is either high (on) or low (off).

| Interface | What it does | Used for |
| --- | --- | --- |
| [`hal::output_pin`][output_pin] | Sets a pin high or low | LEDs, relays |
| [`hal::input_pin`][input_pin] | Reads if a pin is high or low | Buttons, switches |
| [`hal::edge_triggered_interrupt`][edge_triggered_interrupt] | Runs your code when a pin changes | Buttons, "data ready" signals |

```cpp
// This button connects its pin to ground, so the pin is low when pressed
led.level(not button.level());
```

## 📈 Analog

A digital pin is only ever low or high, such as 0 V or 3.3 V. An analog signal
can be any voltage in between, such as 1.2 V. That lets it carry a value, such
as the position of a knob or how bright a room is.

- An **ADC** (analog to digital converter) measures a voltage.
- A **DAC** (digital to analog converter) outputs a voltage.
- **PWM** (pulse width modulation) switches a digital pin on and off so quickly
  that it acts like something in between. An LED that's only on half of the time
  looks dimmer, for example.

| Interface | What it does | Used for |
| --- | --- | --- |
| [`hal::adc16`][adc16] | Measures a voltage, with up to 16 bits | Knobs, light sensors |
| [`hal::adc24`][adc24] | Measures a voltage, with 17 to 24 bits | Weighing scales |
| [`hal::dac16`][dac16] | Outputs a voltage | Speed inputs of motor controllers |
| [`hal::pwm16`][pwm16] | Switches pins on and off quickly | LED brightness, motor speed |
| [`hal::stream_adc16`][stream_adc16] | Measures at a steady rate | Recording audio |
| [`hal::stream_dac16`][stream_dac16] | Outputs voltages at a steady rate | Playing audio |

An ADC reports where the voltage is in its range, not the voltage itself. A
`hal::adc16` always reads from 0 to 65,535, even if its hardware has fewer bits,
so code works with any of them.

A `hal::pwm16` is a group of outputs that share one frequency. Each output is a
[`hal::pwm16_channel`][pwm16_channel] with its own duty cycle, which is how much
of the time it's on:

```cpp
// Set an LED's brightness with a knob
hal::pwm16_channel led = pwm.channels()[0];
led.duty_cycle(hal::upercent16(knob.read()));
```

[`hal::upercent16`][upercent16] is a percentage from 0 to 65,535, where 65,535 is
100%, so it matches what an ADC reads. You can also write a duty cycle as a
floating-point number from 0 to 1, such as `led.duty_cycle(0.25f)` for 25%.

## 📡 Communication

You'll usually give these to a device driver instead of using them yourself.

| Interface | What it does | Used for |
| --- | --- | --- |
| [`hal::i2c`][i2c] | Talks to many chips over the same two wires | Sensors, small displays |
| [`hal::spi_channel`][spi_channel] | Talks to one chip on an SPI bus, usually faster than I2C | Displays, flash memory |
| [`hal::raw_spi_bus`][raw_spi_bus] | Sends and receives bytes on a whole SPI bus | Sharing the bus, LED strips |
| [`hal::serial`][serial] | Exchanges bytes with one other device | Consoles, GPS modules |
| [`hal::serial_interrupt`][serial_interrupt] | Runs your code when bytes arrive | Replying quickly |
| [`hal::can_transceiver`][can_transceiver] | Exchanges messages with every device on a CAN bus | Cars, robot motors |
| [`hal::can_interrupt`][can_interrupt] | Runs your code when a message arrives | Replying quickly |
| [`hal::can_filter`][can_filter] | Picks the messages that the hardware keeps | Ignoring messages for other devices |
| [`hal::can_bus_manager`][can_bus_manager] | Sets the bus speed, and reconnects after too many errors | Setting up a CAN bus |

Several chips can share one SPI bus. A [`hal::spi_bus_manager`][spi_bus_manager]
shares it, and each chip gets a [`hal::spi_bus_channel`][spi_bus_channel] with
its own chip select pin:

```cpp
hal::no_op_lock lock;
hal::spi_bus_manager bus(spi, lock);

hal::spi_bus_channel display(bus, display_select_pin);
hal::spi_bus_channel flash(bus, flash_select_pin);
```

The lock lets several threads share the bus. An application with one thread
doesn't need that, so it uses a [`hal::no_op_lock`][no_op_lock], which does
nothing.

## 🔌 USB

A USB device talks to a host, such as a computer, through endpoints. Most
endpoints carry data in one direction, named from the host's side: an "in"
endpoint sends data to the host, and an "out" endpoint receives data from it.

Each microcontroller only has a certain number of endpoints, so your application
has to decide how to share them out. For example, the STM32F103 has one control
endpoint and up to 7 pairs of an "in" and an "out" endpoint, and a USB serial
port uses two of those pairs. The pairs also share a small amount of memory,
which can run out first. When there's no room for another pair, creating one
throws `hal::device_or_resource_busy`.

| Interface | What it does | Used for |
| --- | --- | --- |
| [`hal::usb::control_endpoint`][usb_control_endpoint] | Connects to the host and answers its setup requests | Every USB device |
| [`hal::usb::bulk_in_endpoint`][usb_bulk_in_endpoint] | Sends large amounts of data | Serial ports, storage |
| [`hal::usb::bulk_out_endpoint`][usb_bulk_out_endpoint] | Receives large amounts of data | Serial ports, storage |
| [`hal::usb::interrupt_in_endpoint`][usb_interrupt_in_endpoint] | Sends small amounts of data quickly | Keyboards, mice, game controllers |
| [`hal::usb::interrupt_out_endpoint`][usb_interrupt_out_endpoint] | Receives small amounts of data quickly | Keyboard lights |
| [`hal::usb::interface`][usb_interface] | One thing the device can do. A device can have several. | A serial port, a keyboard |

USB's "interrupt" endpoints aren't CPU [interrupts](#interrupts). It's the USB
name for small transfers that the host checks for regularly.

You'll rarely call these yourself. Your application creates the endpoints it
needs, and gives them to the
[`libhal-usb`](https://libhal.github.io/api/libhal-usb/main/) library, which
builds USB devices from them, such as a serial port.

## ⏱️ Time

| Interface | What it does | Used for |
| --- | --- | --- |
| [`hal::steady_clock`][steady_clock] | Counts up at a steady rate | Measuring how long something takes |
| [`hal::timed_interrupt`][timed_interrupt] | Runs your code after a delay, once or repeatedly | Regular tasks |

```cpp
auto const start = clock.uptime();
draw_screen();
auto const ticks = clock.uptime() - start;
auto const milliseconds =
  (ticks * 1000) / clock.frequency().numerical_value_in(Hz);
```

To wait, use [`hal::sleep_for()`](waiting.md) instead of a clock.

## ⚡ Interrupts

An interrupt is a signal from the hardware that something has happened, such as
a pin changing or a timer running out. The CPU pauses the code that it's running
and jumps to a function called the **interrupt handler**. When the handler
returns, the CPU continues where it left off. This can happen at almost any
point in your code.

The handler is part of the driver. It does what the hardware needs, such as
clearing the interrupt's flag, and it calls your **callback** to notify you that
the event has occurred. So your callback runs while the rest of your code is
paused, even if that code was in the middle of something.

These are all of the interrupts in libhal:

| Interface | Calls your callback when | Callback | Subscribe with |
| --- | --- | --- | --- |
| [`hal::edge_triggered_interrupt`][edge_triggered_interrupt] | A pin goes high or low | [`hal::edge_triggered_callback`][edge_triggered_callback] | `on_trigger()` |
| [`hal::timed_interrupt`][timed_interrupt] | A delay ends | [`hal::timed_callback`][timed_callback] | `on_expire()` |
| [`hal::serial_interrupt`][serial_interrupt] | Bytes stop arriving, or the buffer is filling up | [`hal::serial_receive_callback`][serial_receive_callback] | `on_receive()` |
| [`hal::can_interrupt`][can_interrupt] | A CAN message arrives | [`hal::can_receive_callback`][can_receive_callback] | `on_receive()` |
| [`hal::can_bus_manager`][can_bus_manager] | The CAN bus disconnects after too many errors | [`hal::can_bus_off_callback`][can_bus_off_callback] | `on_bus_off()` |
| [`hal::usb::control_endpoint`][usb_control_endpoint] | The USB host resets, sets up or suspends the device | [`hal::usb::bus_event_callback`][usb_bus_event_callback] | `on_bus_event()` |
| [`hal::usb::bulk_out_endpoint`][usb_bulk_out_endpoint] | Data arrives from the USB host | [`hal::usb::receive_callback`][usb_receive_callback] | `on_receive()` |
| [`hal::usb::interrupt_out_endpoint`][usb_interrupt_out_endpoint] | Data arrives from the USB host | [`hal::usb::receive_callback`][usb_receive_callback] | `on_receive()` |

They all work in a similar way. A callback is an object with a function for the
handler to call. This one counts pulses from a water flow meter:

```cpp
class pulse_counter final : public hal::edge_triggered_callback
{
public:
  void callback(bool) noexcept override
  {
    m_count = m_count + 1;
  }

  int count() const
  {
    return m_count;
  }

private:
  int volatile m_count = 0;
};
```

Subscribe it to the interrupt:

```cpp
pulse_counter pulses;
auto const subscription = flow_meter.on_trigger(pulses);
```

The handler calls it on each pulse, until `subscription` is destroyed.

There are three rules for writing a callback:

- **Keep it short.** The code that was interrupted can't continue until your
  callback returns. Don't do anything that waits, such as calling
  `hal::sleep_for()` or reading a sensor over I2C.
- **Avoid code that can fail.** This includes throwing exceptions, even ones
  that you catch inside the callback, and calling driver functions that can
  throw. An interrupt is a bad place to recover from an error, so leave that
  work to your application.
- **Never let an exception leave it.** Every callback function is `noexcept`. If
  an exception tries to leave one, C++ calls `std::terminate()`, which ends your
  application.

If an event needs more work than that, split the work in two. The callback only
records that the event happened, and your application does the rest when it's
ready. `pulse_counter` works this way. Its callback adds one to a count, and the
application reads that count later to do the slower work, such as updating a
display:

```cpp
while (true) {
  update_display(pulses.count());
  hal::sleep_for(1s);
}
```

## 🌡️ Sensors

Every sensor has a `read()` function that returns its latest reading, as a whole
number in a small unit:

| Interface | Measures | Unit |
| --- | --- | --- |
| [`hal::temperature_sensor`][temperature_sensor] | Temperature | Nanokelvin |
| [`hal::pressure_sensor`][pressure_sensor] | Pressure, compared to a vacuum | Micropascals |
| [`hal::volt_sensor`][volt_sensor] | Voltage | Microvolts |
| [`hal::current_sensor`][current_sensor] | Electrical current | Microamperes |
| [`hal::distance_sensor`][distance_sensor] | Distance | Micrometers |
| [`hal::rotation_sensor`][rotation_sensor] | How far something has turned | Counts |
| [`hal::angular_velocity_sensor`][angular_velocity_sensor] | How fast something turns | Microdegrees per second |
| [`hal::accelerometer`][accelerometer] | Acceleration, on 3 axes | Millionths of a g |
| [`hal::gyroscope`][gyroscope] | How fast it's being turned, on 3 axes | Microdegrees per second |
| [`hal::magnetometer`][magnetometer] | Magnetic field, on 3 axes | Nanoteslas |

The [`hal::to_` functions][to_functions] convert a reading to a more familiar
unit. A rotation sensor also needs its scale, because each one has a different
number of counts per turn:

```cpp
auto const milliamps = hal::to_milliamperes(current_sensor.read());
auto const tilt = hal::to_milli_gravity(accelerometer.read().x);
auto const turns = hal::to_revolutions(encoder.read(), encoder.scale());
```

## 🦾 Motors and servos

A **motor** rotates a shaft continuously, to spin something such as a fan or a
wheel. A **servo** rotates its shaft to an angle and holds it there, to position
something such as the joint of a robot arm.

| Interface | What it does |
| --- | --- |
| [`hal::motor`][motor] | Sets how much power a motor gets. Its speed depends on the load. |
| [`hal::velocity_motor`][velocity_motor] | Keeps a motor at the speed you set |
| [`hal::basic_servo`][basic_servo] | Moves to an angle |
| [`hal::feedback_servo`][feedback_servo] | Also reports its angle, and whether it's moving |
| [`hal::velocity_servo`][velocity_servo] | Also sets how fast it moves |
| [`hal::torque_servo`][torque_servo] | Also sets how hard it pushes |
| [`hal::veltor_servo`][veltor_servo] | Also sets both velocity and torque |

```cpp
fan_motor.power(0.5f);                // 50% power
wheel_motor.velocity(120 * rev / min);
arm_servo.position(90 * deg);
```

The servo interfaces build on each other. Each one can be used as any interface
that its arrows lead to:

```mermaid
flowchart BT
  velocity(["hal::velocity_servo"]) --> feedback(["hal::feedback_servo"])
  torque(["hal::torque_servo"]) --> feedback
  veltor(["hal::veltor_servo"]) --> feedback
  feedback --> basic(["hal::basic_servo"])
```

For example, you can pass a `hal::velocity_servo` to a function that takes a
`hal::basic_servo`. When you write a function, ask for the simplest interface
that does the job, so that it works with the most hardware.

The two motor interfaces are separate, so a `hal::velocity_motor` can't be used
as a `hal::motor`.

## 🧰 System

Most applications only pass these to drivers:

| Interface | What it does |
| --- | --- |
| [`hal::basic_lock`][basic_lock] | Lets one thread at a time use something |
| [`hal::pollable_lock`][pollable_lock] | A `basic_lock` that can also try once and give up |
| [`hal::timed_lock`][timed_lock] | A `pollable_lock` that can also give up after a set time |
| [`hal::memory_copier`][memory_copier] | Copies memory, usually without the processor's help |
| [`hal::blocking_waiter`][blocking_waiter] | Makes `hal::sleep_for()` and drivers [wait](waiting.md). Your platform or operating system provides it. |

[accelerometer]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal13accelerometerE
[adc16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5adc16E
[adc24]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5adc24E
[angular_velocity_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal23angular_velocity_sensorE
[basic_lock]: https://libhal.github.io/api/libhal/main/lock.html#_CPPv4N3hal10basic_lockE
[basic_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal11basic_servoE
[blocking_waiter]: https://libhal.github.io/api/libhal/main/waiter.html#_CPPv4N3hal15blocking_waiterE
[can_bus_manager]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal15can_bus_managerE
[can_bus_off_callback]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal20can_bus_off_callbackE
[can_filter]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4I0EN3hal10can_filterE
[can_interrupt]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal13can_interruptE
[can_receive_callback]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal20can_receive_callbackE
[can_transceiver]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal15can_transceiverE
[current_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal14current_sensorE
[dac16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal5dac16E
[distance_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal15distance_sensorE
[edge_triggered_callback]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal23edge_triggered_callbackE
[edge_triggered_interrupt]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal24edge_triggered_interruptE
[feedback_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal14feedback_servoE
[gyroscope]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal9gyroscopeE
[i2c]: https://libhal.github.io/api/libhal/main/i2c.html#_CPPv4N3hal3i2cE
[input_pin]: https://libhal.github.io/api/libhal/main/gpio.html#_CPPv4N3hal9input_pinE
[magnetometer]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal12magnetometerE
[memory_copier]: https://libhal.github.io/api/libhal/main/memory_copier.html#_CPPv4N3hal13memory_copierE
[motor]: https://libhal.github.io/api/libhal/main/motor.html#_CPPv4N3hal5motorE
[no_op_lock]: https://libhal.github.io/api/libhal/main/lock.html#_CPPv4N3hal10no_op_lockE
[output_pin]: https://libhal.github.io/api/libhal/main/gpio.html#_CPPv4N3hal10output_pinE
[pollable_lock]: https://libhal.github.io/api/libhal/main/lock.html#_CPPv4N3hal13pollable_lockE
[pressure_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal15pressure_sensorE
[pwm16]: https://libhal.github.io/api/libhal/main/pwm.html#_CPPv4N3hal5pwm16E
[pwm16_channel]: https://libhal.github.io/api/libhal/main/pwm.html#_CPPv4N3hal13pwm16_channelE
[raw_spi_bus]: https://libhal.github.io/api/libhal/main/spi.html#_CPPv4N3hal11raw_spi_busE
[rotation_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal15rotation_sensorE
[serial]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal6serialE
[serial_interrupt]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal16serial_interruptE
[serial_receive_callback]: https://libhal.github.io/api/libhal/main/serial.html#_CPPv4N3hal23serial_receive_callbackE
[spi_bus_channel]: https://libhal.github.io/api/libhal/main/spi.html#_CPPv4N3hal15spi_bus_channelE
[spi_bus_manager]: https://libhal.github.io/api/libhal/main/spi.html#_CPPv4I0EN3hal15spi_bus_managerE
[spi_channel]: https://libhal.github.io/api/libhal/main/spi.html#_CPPv4N3hal11spi_channelE
[steady_clock]: https://libhal.github.io/api/libhal/main/steady_clock.html#_CPPv4N3hal12steady_clockE
[stream_adc16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal12stream_adc16E
[stream_dac16]: https://libhal.github.io/api/libhal/main/analog.html#_CPPv4N3hal12stream_dac16E
[temperature_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal18temperature_sensorE
[timed_callback]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal14timed_callbackE
[timed_interrupt]: https://libhal.github.io/api/libhal/main/interrupts.html#_CPPv4N3hal15timed_interruptE
[timed_lock]: https://libhal.github.io/api/libhal/main/lock.html#_CPPv4N3hal10timed_lockE
[to_functions]: https://libhal.github.io/api/libhal/main/units.html
[torque_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal12torque_servoE
[upercent16]: https://libhal.github.io/api/libhal/main/units.html#_CPPv4N3hal10upercent16E
[usb_bulk_in_endpoint]: https://libhal.github.io/api/libhal/main/usb.html#_CPPv4N3hal3usb16bulk_in_endpointE
[usb_bulk_out_endpoint]: https://libhal.github.io/api/libhal/main/usb.html#_CPPv4N3hal3usb17bulk_out_endpointE
[usb_bus_event_callback]: https://libhal.github.io/api/libhal/main/usb.html#_CPPv4N3hal3usb18bus_event_callbackE
[usb_control_endpoint]: https://libhal.github.io/api/libhal/main/usb.html#_CPPv4N3hal3usb16control_endpointE
[usb_interface]: https://libhal.github.io/api/libhal/main/usb.html#_CPPv4N3hal3usb9interfaceE
[usb_interrupt_in_endpoint]: https://libhal.github.io/api/libhal/main/usb.html#_CPPv4N3hal3usb21interrupt_in_endpointE
[usb_interrupt_out_endpoint]: https://libhal.github.io/api/libhal/main/usb.html#_CPPv4N3hal3usb22interrupt_out_endpointE
[usb_receive_callback]: https://libhal.github.io/api/libhal/main/usb.html#_CPPv4N3hal3usb16receive_callbackE
[velocity_motor]: https://libhal.github.io/api/libhal/main/motor.html#_CPPv4N3hal14velocity_motorE
[velocity_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal14velocity_servoE
[veltor_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal12veltor_servoE
[volt_sensor]: https://libhal.github.io/api/libhal/main/sensors.html#_CPPv4N3hal11volt_sensorE
