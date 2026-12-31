# Electrical Basics

This page explains the electrical terms that the Hardware pages use, such as
voltage, current, ground and resistance. It also shows how a pin can turn on a
device that needs more current than the pin can supply.

## 🔋 **Voltage and Current:** What flows in a circuit

**Current** is the flow of electric charge through a wire, and is measured in
**amperes** (A), or amps. An LED uses a few milliamperes (mA, thousandths of an
ampere), and a small motor uses several hundred.

**Voltage** is what pushes the current through the circuit, and is measured in
**volts** (V). It's always the difference between two points. For example, a 3 V
battery has a difference of 3 V between its two terminals.

Current only flows if there is a complete path from one terminal of the supply
back to the other. This path is called a **circuit**. Red represents a high
voltage, and blue represents a low voltage:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/electrical-circuit.svg"
</figure>

- **When the switch is open,** the path is interrupted, so no current flows, and
  the LED is off.
- **When the switch is closed,** current flows from the positive terminal
  through the resistor and the LED, and back to the negative terminal. The same
  current flows through every part of this circuit.

### **Ground:** The point that voltages are measured from

One point of the circuit is called **ground**, and it's defined as 0 V. It's
usually the negative terminal of the supply. When a datasheet states that a pin
is at 3.3 V, it means that the voltage between the pin and ground is 3.3 V.

Two boards that are connected to each other need a wire between their grounds,
in addition to the signal wires. Without this wire, the boards have no common 0
V, so one board can't reliably determine whether the other board's signal is
high or low.

## 🚧 **Resistance:** Limiting the current

**Resistance** describes how strongly a part opposes the current, and is
measured in **ohms** (Ω). A resistor is a part with a known resistance.

**Ohm's law** describes how voltage, current and resistance are related:

<div>
<math display="block"><mtext>current</mtext><mo>=</mo><mfrac><mtext>voltage</mtext><mtext>resistance</mtext></mfrac></math>
</div>

A higher voltage increases the current, and a higher resistance reduces it. For
example, if the voltage across a 330 Ω resistor is 3.3 V, a current of 10 mA
flows through it.

### **LED Resistor:** Calculating the current of an LED

The voltage decreases across each part that the current flows through. This is
called a **voltage drop**. The voltage drops of all parts between the pin and
ground add up to the voltage of the pin.

The voltage drop of an LED stays almost the same, regardless of the current. For
a red LED, it's about 2 V. The rest of the pin's voltage is across the resistor:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/electrical-led-drop.svg"
</figure>

With a 3.3 V pin, the voltage across the resistor is 3.3 V − 2 V = 1.3 V. Ohm's
law then determines the current, which is the same in the resistor and the LED:

<div>
<math display="block"><mfrac><mrow><mn>1.3</mn><mtext>&nbsp;V</mtext></mrow><mrow><mn>330</mn><mtext>&nbsp;Ω</mtext></mrow></mfrac><mo>≈</mo><mn>4</mn><mtext>&nbsp;mA</mtext></math>
</div>

A current of 4 mA is enough for most LEDs to be clearly visible. The resistor can
be on either side of the LED, because they're connected **in series**, which
means one after the other.

### **Short Circuit:** A path without resistance

A **short circuit** is a path between the supply voltage and ground that has
almost no resistance. In this circuit, closing the switch creates one:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/electrical-short-circuit.svg"
</figure>

According to Ohm's law, a very low resistance results in a very large current.
It's usually more than the supply can deliver, so the voltage collapses, and the
LED turns off. The current heats up everything that it flows through. It can
destroy the supply and other parts, melt the insulation of wires, and cause a
battery to catch fire.

Most short circuits are accidents, such as a loose wire or a piece of metal that
touches both the supply voltage and ground.

Disconnect the power before you change the wiring, and check the supply voltage
and ground for a short circuit before you connect it again. [Using a
Multimeter](#using-a-multimeter-finding-problems) explains how.

### **Power:** Why parts get hot

**Power** is the energy that a part uses per second, and is measured in
**watts** (W). In a resistor, all of it becomes heat:

<div>
<math display="block"><mtext>power</mtext><mo>=</mo><mtext>voltage</mtext><mo>×</mo><mtext>current</mtext></math>
</div>

Every part has a maximum power. For example, many small resistors are rated for
0.25 W. The LED's resistor above uses 1.3 V × 4 mA ≈ 5 mW, which is far below
this limit. A 10 Ω resistor that's connected directly to 5 V has a current of
0.5 A and uses 2.5 W, so it overheats and burns.

### **Voltage Divider:** Two resistors in series

If two resistors are connected in series between a voltage and ground, the
voltage at the point between them depends on their resistances. This circuit is
called a **voltage divider**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/electrical-voltage-divider.svg"
</figure>

The same current flows through both resistors, so according to Ohm's law, the
voltage drop across each one is proportional to its resistance. In this circuit,
both have the same resistance, so each one has half of the 3.3 V.

With different resistors, the larger one has the larger voltage drop. In the
following circuit, the lower resistor has 20 kΩ of the 30 kΩ in total. This is
two thirds, so the voltage drop across it is two thirds of 3.3 V, which is 2.2
V:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/electrical-voltage-divider-uneven.svg"
</figure>

Voltage dividers are common in sensor circuits:

- **A battery** with a voltage that's too high for an analog pin can be measured
  through a voltage divider. See [Voltage
  Divider](../hardware/adc.md#voltage-divider-measuring-a-higher-voltage) on the
  ADC page.
- **A thermistor** is a resistor whose resistance depends on its temperature.
  Together with a second resistor, it produces a voltage that an ADC can
  measure.

A voltage divider isn't suitable as a power supply. A device that's connected to
the middle draws current through the upper resistor, which reduces the voltage,
and the voltage changes whenever the device needs more or less current. Use a
**voltage regulator** instead, which keeps its output voltage constant.

### Learn more about Ohm's law

**🎥 Watch:** this 6 minute video by SparkFun explains voltage, current and resistance.

<div class="video">
<iframe src="https://www.youtube-nocookie.com/embed/8jB6hDUqN0Y" title="Ohm's Law, a video by SparkFun Electronics" loading="lazy" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
</div>

**📖 Read:** SparkFun's tutorial explains the same terms with a water tank.

[Open SparkFun's Ohm's law tutorial](https://learn.sparkfun.com/tutorials/voltage-current-resistance-and-ohms-law/all){ .md-button .md-button--primary target=_blank }

## 🪫 **Capacitors:** Storing a small charge

A **capacitor** stores electric charge, similar to a tiny battery that charges
and discharges very quickly. Its size is called its **capacitance**, and is
measured in **farads** (F). Most are much smaller than one farad, so they're
labelled in microfarads (µF, millionths of a farad) or nanofarads (nF,
billionths).

The voltage of a capacitor can't change instantly, because it first has to
charge or discharge. This is used to keep a voltage steady. When a chip switches
many transistors at once, it needs a short burst of current. A capacitor next to
the chip supplies this burst, so the supply voltage doesn't drop. It's called a
**decoupling capacitor**, and most datasheets ask for one of 100 nF at each
supply pin.

Boards already have these capacitors. You only need to add them if you design
your own board, or use a chip without a board.

## 🎚️ **Transistors:** Switches without moving parts

A **transistor** is a switch that's controlled by a voltage instead of a finger.
Chips contain up to billions of them, and a single one can turn a motor on and
off.

The most common type is the **MOSFET**. It has three terminals. The voltage at
the **gate** determines whether current can flow between the **drain** and the
**source**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/electrical-mosfet.svg"
</figure>

- **When the gate is at the same voltage as the source,** the MOSFET is off, and
  acts like an open switch.
- **When the gate is a few volts higher than the source,** the MOSFET is on, and
  acts like a closed switch with a small resistance. This is called its
  **on-resistance**. For example, the on-resistance of an AO3400A is at most 48
  mΩ (0.048 Ω) with 2.5 V at its gate.

Almost no current flows into the gate, so a pin can control a much larger
current than it can supply.

This type is called an **N-channel** MOSFET, and is usually placed between a
device and ground. A **P-channel** MOSFET works the other way around. It turns
on when its gate is a few volts **lower** than its source, and is usually placed
between the supply voltage and a device.

### **Output Pins:** Two transistors inside the chip

An output pin has one of each, one above the other. This is called a
**push-pull** output, or a **totem pole**. Both gates receive the same signal,
so only one of the transistors is on at a time:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/electrical-push-pull.svg"
</figure>

- **When the gates are at 0 V,** the P-channel MOSFET is on, and connects the pin
  to the supply voltage, so the pin is high.
- **When the gates are at 3.3 V,** the N-channel MOSFET is on, and connects the
  pin to ground, so the pin is low.

The pictures on the [GPIO](../hardware/gpio.md) page show these transistors as
switches.

These transistors are tiny, so their on-resistance is much higher than that of a
separate MOSFET. For example, an output of an STM32F103 can be up to 0.4 V above
ground at a current of 8 mA, which is a resistance of up to 50 Ω. At larger currents,
this resistance causes two problems. The voltage of the pin is no longer close
to 0 V or 3.3 V, and the transistor heats up. This is why each pin has a maximum
current.

### **Switching a Large Load:** Controlling a pump with a pin

A small water pump needs about 300 mA at 5 V, which is much more than a pin can
supply. In this circuit, the current of the pump flows through a MOSFET, and the
pin only controls the gate:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/electrical-load-switch.svg"
</figure>

```cpp
hal::stm32f1::output_pin pump({ .port = 'B', .pin = 5 });

pump.level(true);  // Turns on the pump
hal::sleep_for(3s);
pump.level(false);
```

Each part has a purpose:

- **The MOSFET** connects the pump to ground when the pin is high. Use a
  **logic-level** MOSFET, such as the AO3400A, which turns on completely at the
  voltage of the pin. Many other MOSFETs need 10 V at the gate. With 3.3 V, they
  only turn on partially, so their resistance is high and they overheat.
- **The 100 kΩ resistor** is a pull-down. While the microcontroller starts, its
  pins are inputs and the gate would float, so the pump could turn on by itself.
- **The diode** protects the MOSFET. A motor contains a coil, and the current of
  a coil can't stop instantly. When the MOSFET turns off, the coil generates a
  spike of high voltage that can destroy the MOSFET. The diode gives the current
  a path back to the 5 V supply until it stops. Its marked end is connected to 5
  V. Relays and solenoids also contain a coil and need the diode, but LEDs and
  heaters don't.

The ground of the 5 V supply and the ground of the microcontroller have to be
connected. The MOSFET responds to the voltage between its gate and its source, so
the pin can only control it if both have the same ground.

[Motor driver
boards](../hardware/actuators.md#motor-drivers-why-an-mcu-pin-isnt-enough)
contain all of these parts, and can also reverse the direction of a motor.

[Open SparkFun's transistor tutorial](https://learn.sparkfun.com/tutorials/transistors/all){ .md-button .md-button--primary target=_blank }

## 🔍 **Using a Multimeter:** Finding problems

A **multimeter** measures voltage, resistance and current. It has a black probe
and a red probe. For most problems, you only need two of its functions:

| Function | Power | How to use it |
| --- | --- | --- |
| Voltage (V⎓) | On | Hold the black probe on ground and the red probe on the point that you want to measure |
| Continuity (🔊) | Off | Hold one probe on each end of a wire. The multimeter beeps if they're connected |

If a circuit doesn't work, check the following:

1. **The supply voltage.** Measure it at the pins of the chip or the sensor,
   instead of at the supply, to include the wires between them.
2. **The ground.** With the power off, use the continuity function between the
   grounds of all boards.
3. **Short circuits.** With the power off, use the continuity function between
   the supply voltage and ground. If it keeps beeping, there is a short circuit.
   A short beep is normal, because the capacitors on the board charge.

!!! warning "Never measure the current between the supply voltage and ground"

    When a multimeter measures current, its probes are connected with almost no
    resistance. If you hold them on the supply voltage and ground, this is a
    short circuit, which blows the multimeter's fuse or damages the supply. To
    measure a current, disconnect a wire of the circuit and connect the
    multimeter in its place.

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "Two boards don't understand each other's signals"

    Check whether their grounds are connected. A signal is a voltage relative to
    ground, so both boards need the same ground. If they are, check whether both
    boards use the same voltage. A 3.3 V chip can be destroyed by a 5 V signal.

??? failure "A chip or a wire gets hot"

    Disconnect the power immediately. The most common cause is a short circuit,
    or a chip that's connected the wrong way around, with the supply voltage at
    its ground pin. Compare the wiring with the datasheet, and check it with the
    continuity function of a multimeter before you connect the power again.

??? failure "The MOSFET gets hot when the motor runs"

    The MOSFET is probably only turned on partially, so its resistance is high.
    Check in its datasheet whether the on-resistance is listed for a gate
    voltage of 2.5 V or 3.3 V. If the lowest listed voltage is 4.5 V or 10 V,
    use a logic-level MOSFET instead.

??? failure "The microcontroller resets when a motor starts"

    A motor needs several times its normal current when it starts. If the supply
    can't provide this current, its voltage drops, and the microcontroller
    resets. Use a separate supply for the motor, or one with a higher maximum
    current, and connect the grounds. [Stall
    Current](../hardware/actuators.md#stall-current-choosing-a-power-supply)
    explains how to choose one.
