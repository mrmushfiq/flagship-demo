# Clinic Reminders

A small front-desk app for a clinic: it lists upcoming appointments.
It is the sample project for the [Flagship](https://github.com/mrmushfiq/flagship)
end-to-end example. **Every patient in it is made up.**

```sh
npm start      # http://localhost:3000
npm test
```

No dependencies; Node 20 or later.

## Layout

- `src/server.mjs`: the HTTP server and API
- `src/appointments/`: appointment rules
- `src/patients/`: patient records (names and phone numbers)
- `public/`: the front-desk page
