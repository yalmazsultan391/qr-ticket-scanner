# Contributing to Ticket Scanner

Thank you for helping make free event entry tools better for student and community organisers.

## Before you start

- Open an issue first for larger changes, so the approach can be agreed before code is written.
- Keep changes focused. One fix or feature per pull request is easier to review and merge.
- Write commit messages, documentation, and pull request descriptions in clear professional English.

## Ground rules

- Never commit real ticket codes, QR images of real tickets, attendee names, roll numbers, passwords, backend URLs, or any other private event data. Use clearly fake sample data in tests and screenshots.
- Never commit secrets of any kind. Backend connection details belong in environment variables, never in the repository.
- Test the gate flow after your change: a first scan must show Valid, a repeat scan of the same code must show Already Used, and an unknown code must show Invalid.
- Keep the app usable on low cost Android phones. Avoid heavy dependencies and large assets.

## Reporting problems

If you used Ticket Scanner at a real event, an issue describing the event size, the number of tickets, and what went wrong at the gate is especially valuable. Real operational feedback is how this project improves.
