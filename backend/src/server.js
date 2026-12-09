import app from "./app.js";

// npm start levanta el servidor que comparte la web y la API.
const port = Number(process.env.PORT || 3000);

app.listen(port, () => {
  console.log(`Huellas disponible en http://localhost:${port}`);
});
