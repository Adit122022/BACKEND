const userSchema = require('../models/user.model');
module.exports.indexController = (req,res)=>{
    const {username , email , password } = req.body;
  const user =  userSchema.create({username , email , password})
    res.send({message:"User created successfully" , user});
    }