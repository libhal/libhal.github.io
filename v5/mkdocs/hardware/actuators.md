# Basics of Actuators

An actuator turns electricity into something physical, such as movement or heat.
Motors, servos and heaters are actuators. They let your program change the real
world.

## ⚡ **Motor Drivers:** Why an MCU pin isn't enough

Most actuators need much more power than a pin of a microcontroller (MCU) can
supply. A small motor needs hundreds of milliamperes, and an MCU pin can often
supply only about 20 mA. The pin is therefore only used as a signal, which
controls a circuit that switches the large current:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/actuators-driver.svg"
</figure>

This circuit is called a **motor driver**. In this name, "driver" means a piece
of hardware, not a class in your program. For an actuator that only turns on and
off, a single transistor is enough. [Electrical
Basics](../foundations/electrical_basics.md#switching-a-large-load-controlling-a-pump-with-a-pin)
shows that circuit.

The motor driver and the microcontroller must share a ground. The voltage of a
signal is measured against ground, so without a shared one, the motor driver
can't read the signal.

### **H-Bridge:** Turning in both directions

The direction of a DC motor depends on the direction of the current. A motor
driver reverses it with four switches, which are transistors. This circuit is
called an **H-bridge**, because the switches and the motor form the letter H:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/actuators-h-bridge.svg"
</figure>

If both switches on the same side were closed, they would connect the supply
directly to ground. This is a short circuit, whose large current destroys the
transistors. Most motor driver chips prevent this, so use one instead of
building an H-bridge yourself.

## 🧰 **Kinds of Actuators:** Choosing one

| Actuator | What it does | How it's controlled |
| --- | --- | --- |
| DC motor | Turns continuously. Its speed depends on the voltage and the load. | [PWM](pwm.md), through a motor driver |
| RC servo | Moves to an angle and holds it, usually within 180° | [PWM](pwm.md#rc-servo-moving-to-an-angle), with pulses of 1 to 2 ms |
| Smart servo or smart motor | Contains a motor, a sensor and a processor, which controls the speed or the position | Commands over [UART](uart.md) or [CAN](can.md) |
| Stepper motor | Turns in small, equal steps, such as 200 per turn | One pulse for each step, through a stepper driver |
| Solenoid | Pulls a metal rod in while it's on, such as in a door lock | An [output pin](gpio.md), through a transistor |
| Relay | Switches another circuit on or off, such as a lamp | An [output pin](gpio.md), through a transistor |
| Heater | Turns electricity into heat | An [output pin](gpio.md) or PWM, through a transistor |

A 3D printer uses several of them. Stepper motors move the print head, a heater
melts the plastic, and a DC motor turns the fan that cools it.

## 🔁 **Closed Loop:** Reaching a target

The speed of a motor depends on more than the power that you apply. With the
same power, a robot drives slower uphill, or when its battery is almost empty.
There are two ways to deal with this:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/actuators-loops.svg"
</figure>

- **Open loop:** the controller applies a fixed power, and doesn't know how fast
  the motor turns. This is simple and cheap, and works well for a fan.
- **Closed loop:** a [sensor](sensors.md) measures the speed. If the motor is too
  slow, the controller increases the power, and if it's too fast, the controller
  reduces it. This is also called **feedback control**.

The controller can be a function in your program, which reads an
[encoder](timers_and_counters.md#encoders-counting-rotation). In servos and
smart motors, it's inside the actuator, so your program only sends the target.

## 🧱 **Motor and Servo Interfaces:** Controlling an actuator

libhal separates motors, which turn continuously, from servos, which move to a
position:

| Interface | You set | Loop |
| --- | --- | --- |
| [`hal::motor`][motor] | The power, from -100% to 100% | Open |
| [`hal::velocity_motor`][velocity_motor] | The speed | Closed |
| [`hal::basic_servo`][basic_servo] | The position | Closed, inside the servo |
| [`hal::feedback_servo`][feedback_servo] | The position. It also returns the measured position. | Closed |
| [`hal::velocity_servo`][velocity_servo] | The position, and how fast to move there | Closed |
| [`hal::torque_servo`][torque_servo] | The position, and the torque to use | Closed |
| [`hal::veltor_servo`][veltor_servo] | The position, the speed and the torque | Closed |

**Torque** is the strength of a rotation. A motor with more torque can lift a
heavier weight.

[libhal-actuator](https://github.com/libhal/libhal-actuator) has the drivers for
these. It supports RC servos, Dynamixel servos, and RMD motors.

!!! warning "Not tested on hardware yet"

    The libhal 5 drivers for [Dynamixel servos][issue_dynamixel], [RMD DRC
    motors][issue_drc] and [RMD MC-X motors][issue_mc_x] haven't been tested on
    hardware yet.

<!-- TODO(libhal/libhal-actuator#87, #88, #89): remove this box once they are -->

### **Motors:** Turning at a speed

`hal::motor` takes a percentage of the available power. A negative value turns
the motor in the other direction:

```cpp
motor.power(0.5f);   // 50% forwards
motor.power(-0.5f);  // 50% backwards
motor.power(0.0f);   // Off
```

`hal::velocity_motor` takes a speed, and measures it:

```cpp
wheel.velocity(60 * rev / min);

auto const speed = hal::to_rpm(wheel.status().velocity);
```

Both functions return immediately, and the motor keeps turning until you give it
another command. The motor needs some time to speed up, so the measured speed is
lower than the target at first.

If the target is faster than the motor can turn, it turns at its highest speed,
which `velocity_range()` returns.

### **Servos:** Moving to a position

This code moves an RC servo to the middle of its range:

```cpp
hal::stm32f1::pwm<hal::stm32f1::timer3::pb4> pwm({ .frequency = 50 * Hz });
hal::actuator::rc_servo servo(pwm.channels()[0]);

servo.position(45 * deg);
```

`position()` also returns immediately, before the servo has reached the
position. An RC servo can't tell your program where it is, so wait long enough
for the movement. A `hal::feedback_servo` can, with `position()` without a
parameter and `is_moving()`:

```cpp
arm.position(90 * deg);
while (arm.is_moving()) {
  hal::sleep_for(10ms);
}
```

A servo moves as fast as it can, which can throw an object out of a gripper. To
move an RC servo more slowly, move it in small steps:

```cpp
// 90 degrees in about 1.8 seconds
for (int angle = 0; angle <= 90; angle++) {
  servo.position(angle * deg);
  hal::sleep_for(20ms);
}
```

A `hal::velocity_servo` does this by itself. Set the speed with `configure()`.

## 🛑 **Stopping Safely:** When your program fails

An actuator continues to do what it was told last. If your program stops because
of an error, the PWM hardware still generates its signal, so the motor keeps
turning and the heater stays on. Plan for this before you connect anything that
can hurt someone:

- **Handle errors.** If a sensor of a closed loop stops working, turn off the
  motor. Without a measurement, the controller can increase the power up to
  100%.
- **Turn everything off in the terminate handler.** This function runs when an
  exception isn't caught. The application from [Getting
  Started](../getting_started.md) already has one, in `runtime.cpp`.
- **Use a watchdog.** This is a timer that resets the microcontroller if your
  program doesn't restart the timer regularly, such as when it's stuck in a
  loop. Most motor drivers turn off the motor while the pins of the
  microcontroller are reset.
- **Add an emergency stop.** This is a switch that disconnects the power of the
  motors. It works even if the program doesn't.

`enable(false)` turns off the power of a motor or a servo. The motor then turns
freely, so an arm that holds a weight falls down.

## 🔋 **Stall Current:** Choosing a power supply

A motor draws the most current when it's powered but can't turn, which is called
a **stall**. This also happens for a moment each time the motor starts. The
**stall current** can be ten times higher than the current of a motor that turns
freely.

Choose a motor driver and a power supply that can supply the stall current,
which is stated in the datasheet of the motor. For several motors that start at
the same time, add their stall currents.

Don't power a motor from the 3.3 V pin of your board. Its regulator is only made
for the microcontroller and a few sensors.

## 🛠️ **Using a Motor:** Writing a class that needs one

A robot with one wheel on each side turns when its wheels have different speeds.
This class controls both wheels:

```cpp
class two_wheel_drive final
{
public:
  two_wheel_drive(
    hal::ref<hal::velocity_motor> p_left [[clang::lifetimebound]],
    hal::ref<hal::velocity_motor> p_right [[clang::lifetimebound]])
    : m_left(p_left)
    , m_right(p_right)
  {
  }

  /// Drives forwards, or backwards if the velocity is negative
  void drive(hal::microdegrees_per_second p_velocity)
  {
    m_left->velocity(p_velocity);
    // This motor faces the other way, so it has to turn the other way
    m_right->velocity(-p_velocity);
  }

  /// Turns in place, to the right if the velocity is positive
  void turn(hal::microdegrees_per_second p_velocity)
  {
    m_left->velocity(p_velocity);
    m_right->velocity(p_velocity);
  }

private:
  hal::ref<hal::velocity_motor> m_left;
  hal::ref<hal::velocity_motor> m_right;
};
```

[`hal::ref`][ref] is a reference that can be stored in a class. The class uses
the motors without owning them, so the motors must outlive the class.
`[[clang::lifetimebound]]` allows the compiler to warn you if they don't.

The class works with any two motors that have a `hal::velocity_motor`:

```cpp
two_wheel_drive robot(left_wheel, right_wheel);

robot.drive(60 * rev / min);
hal::sleep_for(2s);
robot.turn(30 * rev / min);
hal::sleep_for(1s);
robot.drive(0 * rev / min);
```

To contribute a driver for an actuator to libhal, see [Writing a
Driver](../contributor_guide/writing_a_driver.md).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "The microcontroller restarts when the motor starts"

    The motor's current lowers the supply voltage for a moment, and the
    microcontroller resets when its voltage is too low. Use a separate supply or
    a separate regulator for the microcontroller, and connect the grounds. A
    large capacitor, such as 470 µF, across the motor's supply also helps.

??? failure "The motor doesn't react at all"

    Check these with a
    [multimeter](../foundations/electrical_basics.md#using-a-multimeter-finding-problems):

    - The motor driver and the microcontroller share a ground.
    - The motor's supply has the right voltage.
    - The motor driver's enable or standby pin has the level that turns the
      driver on. The motor driver's datasheet states which level that is.

??? failure "The motor turns in the wrong direction"

    Swap the two wires of a DC motor, or use the opposite sign in your code.

??? failure "The servo hums or gets hot"

    The servo is trying to reach a position that it can't reach, because
    something blocks it or the position is past the end of its range. It draws
    its stall current the whole time, which can destroy it. Move the servo away
    from the end, and check the pulse widths in its datasheet.

??? failure "The servo jitters"

    The supply is probably too weak, so the voltage changes each time the servo
    moves. Power it from a supply of its own, and connect the grounds.

??? failure "A sensor returns wrong readings while a motor runs"

    The current of the motor causes noise in nearby wires, and changes the
    supply voltage. Keep the wires of the motor short and away from the wires of
    the sensor, and use separate supplies.

[basic_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal11basic_servoE
[feedback_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal14feedback_servoE
[issue_drc]: https://github.com/libhal/libhal-actuator/issues/88
[issue_dynamixel]: https://github.com/libhal/libhal-actuator/issues/87
[issue_mc_x]: https://github.com/libhal/libhal-actuator/issues/89
[motor]: https://libhal.github.io/api/libhal/main/motor.html#_CPPv4N3hal5motorE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
[torque_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal12torque_servoE
[velocity_motor]: https://libhal.github.io/api/libhal/main/motor.html#_CPPv4N3hal14velocity_motorE
[veltor_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal12veltor_servoE
[velocity_servo]: https://libhal.github.io/api/libhal/main/servo.html#_CPPv4N3hal14velocity_servoE
