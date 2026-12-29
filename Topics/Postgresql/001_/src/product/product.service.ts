

export const CreateProduct = (data:any)=>{
try {
    return data;
    
} catch (error) {
    throw error
}
}
export const ReadAllProduct = ()=>{
try {
    return "data";
    
} catch (error) {
    throw error
}
}
export const ReadProduct = (id:any)=>{
try {
    return id;
    
} catch (error) {
    throw error
}
}
    export const UpdateProduct = (id:any, data:any)=>{
    try {
        return { id, ...data };
        
    } catch (error) {
        throw error
    }
    }
export const DeleteProduct = (id:any)=>{
try {
    return "Deleted";
    
} catch (error) {
    throw error
}
}
