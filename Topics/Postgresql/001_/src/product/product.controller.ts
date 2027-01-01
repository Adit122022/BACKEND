import Router from "express";
import { CreateProduct,DeleteProduct, ReadAllProduct, ReadProduct, UpdateProduct } from "./product.service.js";

export const productRouter = Router();

productRouter.post("/", async (req, res) => {
  try{
    const productData = await CreateProduct(req.body); 
    res.json({ message: "Product created successfully!"  , product: productData });
  }catch(err){
    if(err instanceof Error) res.status(500).json({ message: err.message });
  }
});


productRouter.get("/", async (_req, res) => {
  try {
    const limit = (Number(_req.query.limit) || 10);
    const page = (Number(_req.query.page) || 1);
     const offset = (page-1)*limit ;
    const products = await ReadAllProduct(limit, offset);
    res.json({ message: "Products retrieved successfully!", products });
  } catch (err) {
    if (err instanceof Error) res.status(500).json({ message: err.message });
  }
});

productRouter.get("/:id", async (req, res) => {
  try {
    const product = await ReadProduct(req.params.id);

    if(!product) throw new Error("Product not Found ");

    res.json({ message: "Product retrieved successfully!", product });
  } catch (err) {
    if (err instanceof Error) res.status(500).json({ message: err.message });
  }
});

productRouter.put("/:id", async (req, res) => {
  try {
    const product = await UpdateProduct(req.params.id, req.body);
    if(!product) throw new Error("Product not Found ");
    res.json({ message: "Product updated successfully!", product });
  } catch (err) {
    if (err instanceof Error) res.status(500).json({ message: err.message });
  }
});

productRouter.delete("/:id", async(req, res) => {
  try{
   const product = await DeleteProduct(req.params.id);
    if(!product) throw new Error("Product not Found ");
    res.json({ message: "Product deleted successfully!" });
  } catch (err) {
    if (err instanceof Error) res.status(500).json({ message: err.message });
  }
});