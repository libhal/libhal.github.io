# DMA: Direct Memory Access

DMA is a part of many chips that moves data by itself, so that the processor
doesn't have to.

## ⚙️ **DMA Controller:** How DMA works

Suppose that you send 8 bytes over SPI. The SPI hardware has room for one or two
bytes, so something has to give it the next one each time. Without DMA, that's
the processor:

<figure style="width: 100%; max-width: 560px">
--8<-- "assets/dma-timeline.svg"
</figure>

With DMA, your program says where the data is, where it goes, and how much there
is. The **DMA controller** does the rest, and an interrupt tells your program
when it's done.

That helps in two ways:

- **The processor is free.** It can run other code, or sleep to save power.
- **Nothing gets lost.** DMA is ready for each byte that arrives, even if your
  program is busy with something else.

It isn't always better. Starting a transfer takes some time, so for a few bytes,
it's often faster if the processor moves them.

## 🧱 **Drivers:** Using DMA in your application

You usually don't have to do anything. If a driver can use DMA, it does. For
example, these are the ones for the STM32F1:

| Driver | What DMA does |
| --- | --- |
| `hal::stm32f1::usart` | Stores every byte that arrives |
| `hal::stm32f1::spi` | Sends and receives |
| [`hal::stm32f1::dma_i2c`][dma_i2c] | Sends and receives |
| `hal::stm32f1::adc::stream` | Stores every sample |

While DMA works, the driver waits for it. What your processor does in the
meantime is your choice. See [How Waiting Works](../user_guide/waiting.md).

### **Channels:** Sharing the DMA controller

A DMA controller has a few **channels**, and each one moves the data of one
transfer. On many chips, each channel only works with certain peripherals, so
two drivers sometimes need the same one. Your chip's reference manual lists
them. For example, an STM32F103C8 has seven channels.

What happens when a channel is taken depends on the driver. On the STM32F1:

- `hal::stm32f1::spi` only uses its channels during a transfer. If one is taken,
  the processor moves the bytes instead. That's slower, but still works.
- `hal::stm32f1::usart` and `hal::stm32f1::adc::stream` always need theirs. If
  it's taken, their constructor throws `hal::device_or_resource_busy`.

If you get that exception, use another peripheral. On an STM32F103, `usart1` and
`i2c2` share channel 5, but `usart2` and `i2c2` don't share any.

## 🖼️ **Memory Copier:** Copying memory

DMA can also copy from one place in memory to another, such as a picture for a
display. [`hal::memory_copier`][memory_copier] is the interface for that:

```cpp
copier.copy({ new_picture }, { display_memory });
```

Our [STM32F1
demos](https://github.com/libhal/libhal-arm-mcu/blob/main/v2/demos/platforms/stm32f103c8.cpp)
show how to write one with a [`hal::stm32f1::dma_channel`][dma_channel].

If you want to use DMA in a driver of your own, see [Drivers that use
DMA](../contributor_guide/arm/arm_cortex_m_bringup.md#drivers-that-use-dma).

[dma_channel]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/dma.html#_CPPv4N3hal7stm32f111dma_channelE
[dma_i2c]: https://libhal.github.io/api/libhal-arm-mcu/main/stm32f1/i2c.html#_CPPv4N3hal7stm32f17dma_i2cE
[memory_copier]: https://libhal.github.io/api/libhal/main/memory_copier.html#_CPPv4N3hal13memory_copierE
