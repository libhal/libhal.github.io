# CAN Bus: Controller Area Network

CAN connects many devices with two wires, and keeps working in noisy places.
Cars use it for almost everything, and so do many robots, for motors and
batteries.

## ⚙️ **Differential Signals:** How CAN works

All devices share the same two wires, **CANH** and **CANL**:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/can-bus.svg"
</figure>

A device sends a signal by changing the voltage between the two wires. That's
called a **differential signal**. Electrical noise changes both wires in the
same way, so the difference stays the same. That's why CAN works next to a
motor.

There's no controller that's in charge. Any device can send a message, and every
other device receives it.

### **Messages:** IDs and data

A message has two parts:

- **An ID**, which says what the message is about, not who it's for. For
  example, `0x141` could mean "speed for motor 1".
- **Up to 8 bytes of data.**

A **standard** ID has 11 bits (up to `0x7FF`). An **extended** ID has 29 bits.

### **Arbitration:** When two devices send at once

If two devices send at the same time, the message with the lower ID goes first,
and the other device tries again by itself. This is called **arbitration**. No
data is lost. So give your most important messages the lowest IDs, such as an
emergency stop.

### Learn more about CAN

**🎥 Watch:** this 11 minute video by Electronoobs builds a small CAN network.

<div class="video">
<iframe src="https://www.youtube-nocookie.com/embed/JZSCzRT9TTo" title="CAN Bus: Serial Communication - How It Works?, a video by Electronoobs" loading="lazy" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
</div>

**📖 Read:** Texas Instruments' introduction covers everything, including how the
bits look on the wires.

[Open TI's introduction to CAN](https://www.ti.com/lit/an/sloa101b/sloa101b.pdf){ .md-button .md-button--primary target=_blank }

## 🔌 **Transceivers and Termination:** Wiring it up

- **A CAN transceiver chip.** Your microcontroller makes the bits, but it can't
  drive the two wires itself. A small chip, such as an SN65HVD230, goes between
  its RX and TX pins and the bus.
- **Two 120 Ω resistors**, one at each end of the bus. They're called
  **termination** resistors. Without them, signals bounce back from the ends of
  the wires and mix with the next bits, so devices read wrong ones. To check,
  turn everything off, and measure between CANH and CANL. It should be about 60
  Ω.
- **The same baud rate everywhere.** A device with the wrong rate reads the bits
  at the wrong times, so every message looks damaged to it. It then sends an
  error signal, which interrupts the message for everyone. Common rates are
  1 MHz, 500 kHz, 250 kHz and 125 kHz.

## 🧱 **Interfaces:** Creating the bus

For example, this connects an STM32F103 to a bus at 500 kHz. On another chip,
only the drivers change:

```cpp
hal::no_op_lock lock;
hal::stm32f1::can can(lock, { .baud_rate = 500 * kHz });

std::array<hal::can_message, 16> receive_buffer{};
hal::stm32f1::can::transceiver transceiver(can, receive_buffer);
```

A CAN peripheral can do several things, and libhal has an interface for each.
You only create the ones that you need, so your program stays small:

| Interface | What it does | Who uses it |
| --- | --- | --- |
| [`hal::can_transceiver`][can_transceiver] | Sends and receives messages | Drivers and your application |
| [`hal::can_filter`][can_filter] | Chooses which messages to receive | Drivers and your application |
| [`hal::can_interrupt`][can_interrupt] | Runs your code when a message arrives | Drivers and your application |
| [`hal::can_bus_manager`][can_bus_manager] | Changes the baud rate, and reconnects after errors | Only your application |

The lock is for programs with several threads. If you have one thread, a
`hal::no_op_lock` is right.

!!! note "Some chips can't use CAN and USB together"

    For example, they share the same memory in an STM32F103. The second one that
    you create throws `hal::device_or_resource_busy`. Many other chips can use
    both.

## 📤 **Payload:** Sending a message

```cpp
transceiver.send({
  .id = 0x141,
  .length = 2,
  .payload = { 0x01, 0x2C },
});
```

The `payload` is the data, and `length` is how many bytes of it you use. For an
extended ID, add `.extended = true`.

`send()` hands the message to the hardware, and doesn't wait until it's on the
bus. If the hardware is still busy with earlier messages, it waits until there's
room.

## 📥 **Filters:** Receiving messages

On some chips, such as the STM32F103, no message arrives until you ask for it. A
**filter** does that:

```cpp
hal::stm32f1::can::identifier_filters filters(can);
filters[0].allow(0x241);
filters[1].allow(0x242);
```

The hardware checks the filters, so your program spends no time on messages that
it doesn't need. Each chip has its own kinds of filters. These are the ones of
the STM32F103:

| Filter | What it lets through |
| --- | --- |
| `identifier_filters` | 4 standard IDs |
| `extended_identifier_filters` | 2 extended IDs |
| `mask_filters` | 2 groups of standard IDs |
| `extended_mask_filter` | 1 group of extended IDs |

An STM32F103 has room for up to 13 of these. While you're testing, it's easier
to receive everything:

```cpp
hal::stm32f1::can::bus_manager manager(can);
manager.filter_mode(hal::can_message_acceptance::all);
```

### **Finders:** Looking for a certain ID

Messages that pass the filters go into the receive buffer. A
[`hal::can_message_finder`][can_message_finder] looks for the ones with a
certain ID:

```cpp
hal::can_message_finder motor_status(transceiver, 0x241);

while (true) {
  while (auto const message = motor_status.find()) {
    update_status(message->payload);
  }
  hal::sleep_for(1ms);
}
```

`find()` returns each message once, oldest first, and nothing when there are no
more. You can have as many finders as you like, and they don't disturb each
other.

New messages replace the oldest ones when the buffer is full. So make it large
enough for everything that can arrive between two calls.

### **Interrupts:** Reacting right away

A `hal::can_interrupt` calls you as soon as a message arrives. Only one callback
can use it at a time. If several drivers need it, share it with a
[`hal::can_interrupt_dispatcher`][dispatcher]:

```cpp
hal::stm32f1::can::interrupt interrupt(can);
hal::can_interrupt_dispatcher<2> dispatcher(interrupt);

left_motor motor1(transceiver, dispatcher[0]);
right_motor motor2(transceiver, dispatcher[1]);
```

## 🚨 **Bus-Off:** When a device disconnects itself

If a device can't send its messages, it counts the errors. After too many, it
disconnects itself, so that it doesn't disturb the others. This is called
**bus-off**, and `send()` then throws `hal::operation_not_permitted`.

Your application decides when to connect again:

```cpp
try {
  transceiver.send(message);
} catch (hal::operation_not_permitted const&) {
  manager.bus_on();
}
```

If it keeps happening, look for a loose wire, a missing resistor, or a device
with a different baud rate.

## 🛠️ **Using the Bus:** Writing a class that needs it

This class controls a made-up motor. To set its speed, you send it two bytes:

```cpp
class wheel final
{
public:
  explicit wheel(hal::ref<hal::can_transceiver> p_can [[clang::lifetimebound]],
                 hal::u32 p_id)
    : m_can(p_can)
    , m_id(p_id)
  {
  }

  /// Turn at this many rotations per minute
  void speed(hal::u16 p_rpm)
  {
    m_can->send({
      .id = m_id,
      .length = 2,
      .payload = { static_cast<hal::byte>(p_rpm >> 8),
                   static_cast<hal::byte>(p_rpm & 0xFF) },
    });
  }

private:
  hal::ref<hal::can_transceiver> m_can;
  hal::u32 m_id;
};
```

[`hal::ref`][ref] is a reference that a class can store. The class doesn't own
the transceiver, it only uses it. `[[clang::lifetimebound]]` lets the compiler
warn you if the transceiver is destroyed before the class.

Each motor has its own ID, so several can share one transceiver:

```cpp
wheel left(transceiver, 0x141);
wheel right(transceiver, 0x142);

left.speed(300);
right.speed(300);
```

If your class has to know about messages right away, also take a
`hal::can_interrupt`. Never take a `hal::can_bus_manager`, because changing the
baud rate would disconnect every other device.

To turn a class like this into a driver that everyone can use, see [Writing a
Driver](../contributor_guide/writing_a_driver.md). If you want to support new
hardware, see [Peripherals and
adapters](../contributor_guide/writing_a_driver.md#peripherals-and-adapters).

## 🔧 **Troubleshooting:** When something goes wrong

??? failure "send() throws hal::timed_out"

    Nobody confirms your messages. On a CAN bus, at least one other device has
    to confirm each one, so **you can't test with a single device**. Check that
    another one is connected and has the same baud rate.

    To test without a second device, turn on `.loop_back = true` in the
    settings. Your device then receives its own messages.

??? failure "I can send, but I don't receive anything"

    Check your filters. Some chips, such as the STM32F103, receive nothing until
    a filter allows it. An extended ID also needs an extended filter.

??? failure "It works on the table, but not in the robot"

    Check that there are exactly two 120 Ω resistors, at the two ends. Many
    devices have one built in. Each extra one lowers the resistance between the
    two wires, and with it the voltage difference that the signal is made of, so
    devices can't read it reliably.

    Also keep the wires from each device to the bus short, and twist CANH and
    CANL together.

[can_bus_manager]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal15can_bus_managerE
[can_filter]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4I0EN3hal10can_filterE
[can_interrupt]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal13can_interruptE
[can_message_finder]: https://libhal.github.io/api/libhal-util/main/can.html#_CPPv4N3hal18can_message_finderE
[can_transceiver]: https://libhal.github.io/api/libhal/main/can.html#_CPPv4N3hal15can_transceiverE
[dispatcher]: https://libhal.github.io/api/libhal-util/main/can.html#_CPPv4I_NSt6size_tEEN3hal24can_interrupt_dispatcherE
[ref]: https://libhal.github.io/api/libhal/main/lifetime.html#_CPPv4I0EN3hal3refE
