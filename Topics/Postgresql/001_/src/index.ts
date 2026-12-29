import "dotenv/config";
import express from  "express";
import morgan from 'morgan'

const app = express();
app.use(express.json());
app.use(express.urlencoded({extended:true}));
app.use(morgan("dev", {skip: (_req, res) => res.statusCode < 400,}));




app.get("/health" , (_req, res)=>{
    res.json({status :"OK"})
})



import { productRouter } from "./product/product.controller.js";
import { pool } from "./config/db.js";
app.use("/product", productRouter);

const port = Number(process.env.PORT ?? 3000);
app.listen(port, async() =>{
    try{
       const result = await pool.query("SELECT 1 ");
       console.log(result.rows);
        console.log(`Server is running on port ${port}`);
        console.log(`POSTGRESQL Database Connected ✅`);

    }catch (error) {
      if(error instanceof Error)  console.error("Error starting the server:", error);
    }
} );