# Changelog

## [Unreleased]

## [1.3.0] - 2027-01-01

### Changed

- eufy-sdk 0.6.0: locking, unlocking and changing the guard mode now wait for
  the answer of the device. A command it refuses fails with a clear error,
  instead of showing a state that was never applied. When the device is slow to
  answer, Gladys reports the command as not confirmed, then updates the state if
  the device confirms it.
- Sensors no longer offer a battery level or a charging state: eufy does not
  report real ones for them. On a sensor already in Gladys, these two values
  stop updating; the "Update" button of the Discovery tab removes them.

### Fixed

- The low battery feature of the contact and motion sensors now follows the
  value eufy reports, in both directions.

### Removed

- Carbon monoxide detection: eufy-sdk no longer reports it. On a device already
  in Gladys, the carbon monoxide value stops updating: do not rely on it.

## [1.2.1] - 2026-12-18

### Security

- The Docker image is now based on Alpine 3.25, which fixes the BusyBox and
  OpenSSL vulnerabilities of the previous base image.
- The `ws` WebSocket library is updated to 8.23, which fixes a memory-exhaustion
  denial of service (GHSA-37g9-w4hg-h9qr).
- BusyBox is upgraded in the Docker image, which fixes a heap buffer overflow
  in `wget` (CVE-2026-124747).

## [1.2.0] - 2026-11-30

### Fixed

- The container image is rebuilt on a patched Alpine base (musl 1.2.6-r3,
  zlib 1.3.2-r1, OpenSSL 3.5.9), replacing a base affected by published
  security advisories. No functional change.

### Changed

- eufy-sdk 0.5.0: commands now reach the devices behind a HomeBase S1 Pro
  (T9000) and the T8N00 PoE station, more models are recognised (T8213,
  T8210C, T8354, T90S0 smoke alarm...), and the realtime events are retried
  when they fail to start.

## [1.1.2] - 2026-10-28

### Changed

- Maintenance release: dependency and build updates, no functional change.

## [1.1.1] - 2026-10-13

### Fixed

- After updating a device from the discovery, a feature the update added (battery
  charging...) shows its value right away instead of staying empty until the
  value changes.

## [1.1.0] - 2026-10-10

### Fixed

- Contact sensors showed a closed door as open, and an open one as closed.

## [1.0.1] - 2026-10-10

### Added

- **First version.** eufy Security cameras, doorbells, smart locks, sensors and
  HomeBase guard mode in Gladys, through the eufy cloud:
  - camera thumbnails published on every detection and doorbell press;
  - doorbell, motion, contact, leak, smoke, CO, siren and battery features;
  - lock / unlock and guard mode control (unlocking and disarming only once
    allowed in the configuration);
  - scene triggers: doorbell pressed, motion detected (person, stranger,
    vehicle, pet), package delivered, alarm triggered;
  - sign-in with a verification code or a captcha straight from the
    configuration form.
