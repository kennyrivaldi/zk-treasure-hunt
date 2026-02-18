fn main(
    // Private inputs (secret - never revealed)
    secret_x: u8,
    secret_y: u8,
    
    // Public inputs (visible to everyone)
    guess_x: pub u8,
    guess_y: pub u8,
    distance: pub u8,
) {
    // Prove the distance is correctly calculated
    let dx = if secret_x > guess_x { 
        secret_x - guess_x 
    } else { 
        guess_x - secret_x 
    };
    let dy = if secret_y > guess_y { 
        secret_y - guess_y 
    } else { 
        guess_y - secret_y 
    };
    let computed_distance = dx + dy;
    assert(computed_distance == distance);
}
