import Router from "express";
import { CreateProduct,DeleteProduct, FetchAllProducts, ReadAllProductWithPagination, ReadProduct, UpdateProduct } from "./product.service.js";

export const productRouter = Router();

productRouter.post("/", async (req, res) => {
  try{
    const productData = await CreateProduct(req.body); 
    res.json({ message: "Product created successfully!"  , product: productData });
  }catch(err){
    if(err instanceof Error) res.status(500).json({ message: err.message });
  }
});
productRouter.get("/all", async(_req, res)=>{
  try{
    const products = await FetchAllProducts();
    res.json({message : "Products retrieved successfully!" , products});
  }catch(err){
    if(err instanceof Error) res.status(500).json({message:err.message});
  }
})

// Limit and  Offset Pagination
productRouter.get("/", async (req, res) => {
  try {
    const limit = (Number(req.query.limit) || 10);
    const page = (Number(req.query.page) || 1);
     const offset = (page-1)*limit ;
    const products = await ReadAllProductWithPagination(limit, offset);
    res.json({ message: "Products retrieved successfully!", products });
  } catch (err) {
    if (err instanceof Error) res.status(500).json({ message: err.message });
  }
});


// Fetch on the basis of Category 
productRrouter.get("/category/:category" , async(req,res)=>{
  try{
    const category = req.params.category;
    const limit = (Number(req.query.limit) || 10);
    const page = (Number(req.query.page) || 1);
    const offset = (page-1)*limit ;
    const products = await ReadAllProductsWithCategory(category, limit, offset);
    res.json({ message: "Products retrieved successfully!", products });
  } catch (err) {
    if (err instanceof Error) res.status(500).json({ message: err.message });
  }
})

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