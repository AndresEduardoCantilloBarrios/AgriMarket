# AgriMarket · MVP funcional (Actividad 3)

Plataforma web que conecta pequeños productores agrícolas con consumidores. Funcionalidad principal operativa:
**publicar producto → buscar en el catálogo → enviar solicitud de compra → aceptar o rechazar**.

## Requisitos
- Node.js **22.13 o superior** (usa el módulo integrado `node:sqlite`).

## Ejecutar
```bash
npm install
npm start          # http://localhost:3000
npm test           # 27 pruebas funcionales automatizadas
```
La base de datos `agrimarket.db` (SQLite) se crea sola con datos de demostración ficticios.

## Cuentas de demostración
| Rol | Correo | Contraseña |
|---|---|---|
| Productor | productor@demo.co | demo1234 |
| Consumidor | consumidor@demo.co | demo1234 |

## Estructura
- `server.js` rutas, reglas de negocio, plantillas HTML y base de datos
- `public/styles.css` guía de estilos (UIKit de la Actividad 2)
- `test.js` pruebas funcionales

## Control de versiones
```bash
git init && git add . && git commit -m "MVP AgriMarket"
git branch -M main
git remote add origin https://github.com/<usuario>/agrimarket-mvp.git
git push -u origin main
```
