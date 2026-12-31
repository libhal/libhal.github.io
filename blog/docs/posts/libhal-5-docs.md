---
date: 2026-12-31
authors:
  - libhal
categories:
  - Docs
---

# The libhal 5 docs are ready to read

The docs for libhal 5 are finished. They're for people who already write
drivers, and for people who have never connected an LED.

<!-- more -->

## If you're new to microcontrollers

Start with [Foundations](https://libhal.github.io/5/foundations/). It explains
what happens between your code and a light that turns on, and you don't need any
experience with electronics.

Then choose what your project needs from
[Hardware](https://libhal.github.io/5/hardware/). Each page explains one part of
a microcontroller: how it works, how to use it with libhal, and what to check
when something goes wrong. Some of the pages also have a simulator that you can
play with.

## If you want to write a driver

[Writing a Driver](https://libhal.github.io/5/contributor_guide/writing_a_driver/)
takes you from an empty file to a tested driver for a temperature sensor. There
are also guides for creating
[your own library](https://libhal.github.io/5/contributor_guide/device_library/)
and for [supporting a new
chip](https://libhal.github.io/5/contributor_guide/add_a_cortex_m_chip/).

## Can I use libhal 5 already?

You can try it. [Getting Started](https://libhal.github.io/5/getting_started/)
shows you how to run a first program. But libhal 5 is still in alpha, so its
APIs can change. We aim to release it by February 2027.

If you need something stable today, use
[libhal 4](https://libhal.github.io/4/). It won't get any more updates after
June 2027, so plan to switch to libhal 5 before then.

Did you find a mistake, or is something hard to understand? Please [open an
issue](https://github.com/libhal/libhal.github.io/issues).
