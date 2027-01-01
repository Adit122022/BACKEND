import { pool } from "../config/db.js";

interface Product {
    title: string;
    description: string;
    price: number;
    stock: number;
    images: string;
  }

export const CreateProduct = async (data:Product)=>{
try {
    const result= await pool.query(
    `INSERT INTO products (title, description, price, stock, images) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [data.title, data.description, data.price, data.stock, data.images],
)
    return result.rows[0];
    
} catch (error) {
    throw error
}
}
export const ReadAllProduct = async (limit: number, offset: number) => {
try {
    const result = await pool.query(`
        SELECT * FROM products 
        ORDER BY created_at DESC
        OFFSET $1 LIMIT $2` ,
         [offset , limit]
        );
    return result.rows;
    
} catch (error) {
    throw error
}
}
export const ReadProduct = async (id:string)=>{
try {
    const result = await pool.query("SELECT * FROM products WHERE id = $1" , [id]);
    return result.rows[0];
    
} catch (error) {
    throw error
}
}
export const UpdateProduct = async (id:string, data:Product)=>{
    try { const result = await pool.query(
        `UPDATE products SET title = COALESCE($1,title) ,
                             description= COALESCE($2,description) ,
                             price = COALESCE($3,price) , 
                             stock = COALESCE($4,stock) , 
                             images = COALESCE($5,images)
                             WHERE id = $6 RETURNING *`,
        [data.title, data.description, data.price, data.stock, data.images, id]
    )
        return result.rows[0];
        
    } catch (error) {
        throw error
    }
    }   
    
export const DeleteProduct = async (id:any)=>{
try {
    const result  = await pool.query("DELETE FROM products WHERE id = $1  RETURNING *" , [id])
    return result.rows[0];
    
} catch (error) {
    throw error
}
}
