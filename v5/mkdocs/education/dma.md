# DMA: Direct Memory Access

DMA is a feature of many chips that transfers data without using the processor.

## ⚙️ **DMA Controller:** How DMA works

For example, consider a transmission of 8 bytes over SPI. The SPI peripheral can
only store one or two bytes at a time, so each byte has to be written to it as
soon as there is space. Without DMA, the processor has to do this:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/dma-timeline.svg"
</figure>

With DMA, the program configures the source, the destination and the length of
the transfer. The **DMA controller** then performs the transfer, and generates
an interrupt when it's complete.

This has two advantages:

- **The processor is available.** It can run other code, or sleep in order to
  save power.
- **Received data isn't lost.** The DMA controller stores each byte as it
  arrives, even if the program is busy.

DMA isn't always faster. Configuring a transfer takes time, so for a few bytes,
it's often faster if the processor transfers them.

## 🧱 **Drivers:** Using DMA in your application

A driver that supports DMA uses it automatically, so your application usually
doesn't have to configure it. These are common uses:

| Peripheral | What DMA does |
| --- | --- |
| [UART](uart.md) | Stores received bytes in the receive buffer |
| [SPI](spi.md) and [I2C](i2c.md) | Transmits and receives data |
| [ADC](adc.md) | Stores samples in memory at a constant rate |

Which drivers use DMA depends on the chip, and is explained in each driver's API
docs.

Most drivers wait until the transfer is complete. Your application determines
what the processor does during this time, which is explained in [How Waiting
Works](../user_guide/waiting.md).

### **Channels:** Sharing the DMA controller

A DMA controller has several **channels**, and each channel performs one
transfer at a time. On many chips, each channel only supports certain
peripherals, so two drivers may need the same channel. The channels of each
peripheral are listed in the chip's reference manual.

The driver determines what happens if its channel is already in use:

- **Its constructor throws an exception**, such as
  `hal::device_or_resource_busy`, if it needs the channel for as long as it
  exists.
- **The processor transfers the data instead**, if the driver only needs the
  channel during a transfer. This is slower, but it works.

To resolve a conflict, use a different peripheral. For example, if `usart1` and
`i2c2` need the same channel, use `usart2` instead of `usart1`.

## 🖼️ **Memory Copier:** Copying memory

DMA can also copy data from one location in RAM to another, such as saving
received data before new data overwrites it. This is what the
[`hal::memory_copier`][memory_copier] interface is for:

```cpp
copier.copy({ received_data }, { saved_data });
```

A memory copier can't send data to a device on a bus, such as a display on SPI.
The SPI driver does that, and it can use DMA for the transfer.

The [STM32F1
demos](https://github.com/libhal/libhal-arm-mcu/blob/main/v2/demos/platforms/stm32f103c8.cpp)
contain an implementation that uses a
[`hal::stm32f1::dma_channel`][dma_channel].

To use DMA in your own driver, see [Drivers that use
DMA](../contributor_guide/arm/arm_cortex_m_bringup.md#drivers-that-use-dma).

[dma_channel]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/dma.html#_CPPv4N3hal7stm32f111dma_channelE
[memory_copier]: https://libhal.github.io/api/libhal/main/memory_copier.html#_CPPv4N3hal13memory_copierE
